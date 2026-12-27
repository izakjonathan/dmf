import { createHmac } from "node:crypto";
import type { Payment, Workspace } from "./model.ts";
import { PaymentReportingError, reportingCprTarget } from "./payment-reporting.ts";
import { bankAccount, lastPaidWith } from "./payout-change.ts";
import { workspaceDatabase } from "./workspace-db-http.ts";
import { workspaceAuditChanges } from "./workspace-db-audit.ts";
import {
  openRecord, payoutContext, payoutKeys, sealRecord, stateContext, workspaceEncryptionKeys,
  type PayoutDetails, type PayoutRow,
} from "./workspace-db-codec.ts";

export class WorkspaceDatabaseError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// A save needs the stored state it replaces, to find edited payout details and audit
// events. A route has normally just read that same revision, and a revision never
// changes content, so the sealed text of recent reads is kept briefly and reused
// instead of fetching and decrypting the whole workspace again.
const recentReads = new Map<number, { venue: string; envelope: string; at: number }>();
const recentWindowMs = 30_000;
function rememberRead(revision: number, venue: string, envelope: string) {
  const now = Date.now();
  for (const [key, entry] of recentReads) if (now - entry.at > recentWindowMs) recentReads.delete(key);
  recentReads.set(revision, { venue, envelope, at: now });
  while (recentReads.size > 3) recentReads.delete(recentReads.keys().next().value!);
}

export function operationalDatabase() {
  const keys = workspaceEncryptionKeys();
  const query = workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");

  async function metadata() {
    const [row] = await query("SELECT initialized FROM stagebook_workspace.state WHERE venue_id=stagebook_workspace.venue()");
    if (!row) throw new WorkspaceDatabaseError("The database workspace has not been imported.", 503);
    return { initialized: row[0] === "t" || row[0] === "true" };
  }

  async function read(ifRevision?: number) {
    const [row] = await query(
      `SELECT venue_id, revision, CASE WHEN revision = $1::bigint THEN NULL ELSE envelope END
       FROM stagebook_workspace.state WHERE venue_id=stagebook_workspace.venue()`,
      [ifRevision ?? null],
    );
    if (!row || !row[0]) throw new WorkspaceDatabaseError("The database workspace has not been imported.", 503);
    const venue = row[0];
    const revision = Number(row[1]);
    if (row[2] === null && revision === ifRevision) return { venue, unchanged: true as const };
    if (!row[2]) throw Error("Database workspace payload is missing.");
    const state = openRecord<Workspace>(JSON.parse(row[2]), keys.workspaceRing, stateContext(venue, revision));
    if (state.revision !== revision) throw Error("Database workspace revision did not match.");
    rememberRead(revision, venue, row[2]);
    return { venue, state };
  }

  async function current() {
    const result = await read();
    if (!result.state) throw Error("Could not load the current database workspace.");
    return { venue: result.venue, state: result.state };
  }

  async function lookup(venue: string, references: string[]) {
    const rows = new Map<string, { musicianId: string; details: PayoutDetails }>();
    if (!references.length) return rows;
    const records = await query(
      `SELECT reference, musician_id, envelope FROM stagebook_workspace.payouts
       WHERE venue_id=stagebook_workspace.venue()
       AND reference IN (SELECT jsonb_array_elements_text($1::jsonb))`,
      [JSON.stringify([...new Set(references)])],
    );
    for (const [reference, musicianId, envelope] of records) {
      if (!reference || !musicianId || !envelope) throw Error("Invalid payout record.");
      rows.set(reference, {
        musicianId,
        details: openRecord(JSON.parse(envelope), keys.payoutRing, payoutContext(venue, reference, musicianId)),
      });
    }
    return rows;
  }

  function detailsOf(value?: Partial<PayoutDetails>): PayoutDetails {
    return Object.fromEntries(payoutKeys.map(key => [key, String(value?.[key] ?? "")])) as PayoutDetails;
  }

  async function stripPayouts(venue: string, state: Workspace, previous: Workspace): Promise<PayoutRow[]> {
    const members = (state.bookings ?? []).flatMap(booking => booking.members.map(member => ({ member, booking })));
    const profiles = new Map(state.musicians.map(person => [person.id, person]));
    const edited = (value?: Partial<PayoutDetails>) => payoutKeys.some(key => Boolean(value?.[key]));
    const previousMembers = new Map((previous.bookings ?? []).flatMap(booking =>
      booking.members.map(member => [member.id, member] as const)));
    const previousProfiles = new Map(previous.musicians.map(person => [person.id, person]));
    const targets = members.map(({ member, booking }) => {
      const before = previousMembers.get(member.id);
      const oldProfile = before && profiles.get(before.musicianId);
      const prior = member.sensitiveRef ?? profiles.get(member.musicianId)?.sensitiveRef;
      const previousOwner = before && oldProfile?.mergedInto === member.musicianId && before.musicianId !== member.musicianId &&
        (prior === before.sensitiveRef || prior === previousProfiles.get(before.musicianId)?.sensitiveRef)
        ? before.musicianId : undefined;
      return { member, booking, prior, previousOwner };
    });
    const priorRefs = [
      ...state.musicians.filter(edited).map(person => person.sensitiveRef),
      ...targets.filter(({ member, previousOwner }) => previousOwner || edited(member.payout)).map(({ prior }) => prior),
    ].filter((ref): ref is string => Boolean(ref));
    const existing = await lookup(venue, priorRefs);
    const rows = new Map<string, PayoutRow>();
    function save(value: Partial<PayoutDetails>, owner: string, prior: string | undefined, method: string | undefined, previousOwner?: string) {
      const current = prior ? existing.get(prior) : undefined;
      if (prior && (!current || (current.musicianId !== owner && current.musicianId !== previousOwner)))
        throw Error("Payout reference did not match its owner.");
      const details = detailsOf(value);
      if (details.registration || details.account || details.iban) {
        if (!details.iban && !(details.registration && details.account))
          throw new WorkspaceDatabaseError("Enter complete bank details.", 400);
      } else if (method === "Bank transfer" && current) {
        details.registration = current.details.registration;
        details.account = current.details.account;
        details.iban = current.details.iban;
      }
      details.cpr ||= current?.details.cpr ?? "";
      if (method === "Mobilepay") details.mobilePayNumber ||= current?.details.mobilePayNumber ?? "";
      if (current?.musicianId === owner && payoutKeys.every(key => details[key] === current.details[key])) return prior;
      const reference = createHmac("sha256", keys.payout).update(JSON.stringify([venue, owner, details])).digest("hex");
      rows.set(reference, { reference, musician_id: owner, envelope: sealRecord(details, keys.payout, payoutContext(venue, reference, owner)) });
      return reference;
    }
    // Process booking snapshots against the prior profile reference before updating profiles.
    for (const { member, booking, prior, previousOwner } of targets) {
      const oldDetails = previousOwner && prior ? existing.get(prior)?.details : undefined;
      member.sensitiveRef = previousOwner || edited(member.payout)
        ? save(edited(member.payout) ? member.payout! : oldDetails ?? {},
          member.musicianId, prior, member.paymentType ?? booking.paymentType, previousOwner)
        : prior;
      if (member.payout) {
        for (const key of payoutKeys) delete (member.payout as Partial<PayoutDetails>)[key];
        delete member.payout.phone;
      }
    }
    for (const profile of state.musicians) {
      if (edited(profile)) {
        if (profile.cpr) profile.cprOnFile = true;
        profile.sensitiveRef = save(profile, profile.id, profile.sensitiveRef, profile.preferredPaymentType ?? "Bank transfer");
        if (!profile.cprOnFile && profile.sensitiveRef && existing.get(profile.sensitiveRef)?.details.cpr) profile.cprOnFile = true;
      }
      for (const key of payoutKeys) delete (profile as Partial<PayoutDetails>)[key];
    }
    for (const { member } of members) member.sensitiveRef ??= profiles.get(member.musicianId)?.sensitiveRef;
    return [...rows.values()];
  }

  async function write(state: Workspace, expected: number) {
    if (!Number.isSafeInteger(expected) || expected < 0 || state.revision !== expected + 1)
      throw new WorkspaceDatabaseError("The workspace revision has changed. Refresh and retry.", 409, "WORKSPACE_CONFLICT");
    const cached = recentReads.get(expected);
    let known: { venue: string; state: Workspace } | undefined;
    if (cached && Date.now() - cached.at <= recentWindowMs) {
      try {
        const state = openRecord<Workspace>(JSON.parse(cached.envelope), keys.workspaceRing, stateContext(cached.venue, expected));
        if (state.revision === expected) known = { venue: cached.venue, state };
      } catch { /* Fall back to the stored copy. */ }
    }
    const { venue, state: previous } = known ?? await current();
    if (previous.revision !== expected)
      throw new WorkspaceDatabaseError("The workspace changed while saving. Refresh and retry.", 409, "WORKSPACE_CONFLICT");
    const next = structuredClone(state);
    const payouts = await stripPayouts(venue, next, previous);
    const sealed = sealRecord(next, keys.workspace, stateContext(venue, next.revision));
    const events = workspaceAuditChanges(previous, next);
    const [row] = await query("SELECT stagebook_workspace.commit_state($1, $2, $3::jsonb, $4::jsonb, $5::jsonb)",
      [expected, Boolean(next.auth), JSON.stringify(sealed), JSON.stringify(payouts), JSON.stringify(events)]);
    if (!row || (row[0] !== "t" && row[0] !== "true"))
      throw new WorkspaceDatabaseError("The workspace changed while saving. Refresh and retry.", 409, "WORKSPACE_CONFLICT");
    return next;
  }

  async function audit(action: "contract_read" | "payout_reveal", actor: "admin" | "receipt", bookingId?: string, musicianIds: (string | null)[] = [null]) {
    await query(
      `INSERT INTO stagebook_workspace.audit (venue_id, action, actor, booking_id, musician_id)
       SELECT stagebook_workspace.venue(), $1, $2, $3, item
       FROM jsonb_array_elements_text($4::jsonb) AS item`,
      [action, actor, bookingId ?? null, JSON.stringify(musicianIds)],
    );
  }

  async function sensitiveView(input: { bookingId?: string; memberId?: string; musicianId?: string; mode?: string }) {
    const { state, venue } = await current();
    const booking = input.bookingId && state.bookings?.find(entry => entry.id === input.bookingId);
    const targets = input.bookingId
      ? (booking ? booking.members.filter(member => !input.memberId || member.id === input.memberId)
        .map(member => ({ id: member.id, musicianId: member.musicianId, ref: member.sensitiveRef,
          before: lastPaidWith(state, member.musicianId, booking.id) })) : [])
      : state.musicians.filter(profile => profile.id === input.musicianId && !profile.retainedAnonymouslyAt)
        .map(profile => ({ id: profile.id, musicianId: profile.id, ref: profile.sensitiveRef, before: undefined }));
    if (!targets.length) throw new WorkspaceDatabaseError("Payout record not found.", 404);
    const rows = await lookup(venue, targets.flatMap(target => [target.ref, target.before?.ref].filter((ref): ref is string => Boolean(ref))));
    const reveal = input.mode === "reveal";
    const records = targets.map(({ id, musicianId, ref, before }) => {
      const row = ref ? rows.get(ref) : undefined;
      if (ref && (!row || row.musicianId !== musicianId)) throw Error("Payout reference did not match its owner.");
      const raw = row?.details ?? detailsOf();
      const values = payoutKeys.map(key => [key, reveal || !raw[key] ? raw[key]
        : key === "cpr" ? "••••••••••" : "••••" + (raw[key].length > 4 ? raw[key].slice(-4) : "")]);
      // Only whether the account is another one than last time, never the old number.
      const earlier = before && rows.get(before.ref);
      const now = bankAccount(raw), then = earlier?.musicianId === musicianId ? bankAccount(earlier.details) : "";
      return { id, ...Object.fromEntries(values), ...(before && now && then && now !== then && { changedSince: before.paidOn }) };
    });
    if (reveal) await audit("payout_reveal", "admin", booking ? booking.id : undefined, targets.map(target => target.musicianId));
    return { records };
  }

  async function reportingCprs(state: Workspace, venue: string, payments: readonly Payment[]) {
    const profileRefs = new Map(state.musicians.map(person => [person.id, person.sensitiveRef]));
    const targets = payments.map(payment => ({
      payment, ref: reportingCprTarget(state, payment), profileRef: profileRefs.get(payment.musicianId),
    }));
    const rows = await lookup(venue, targets.flatMap(({ ref, profileRef }) => [ref, profileRef].filter((value): value is string => Boolean(value))));
    const cprs = new Map<string, string>();
    const normalized = (cpr: string) => cpr.replaceAll("-", "");
    for (const { payment, ref, profileRef } of targets) {
      if (!ref) continue;
      const row = rows.get(ref);
      if (!row || row.musicianId !== payment.musicianId)
        throw new PaymentReportingError("Verify the recipient CPR and enter it manually for this export.", 409);
      const profile = profileRef && rows.get(profileRef);
      if (profile && profile.musicianId === payment.musicianId && profile.details.cpr &&
          normalized(profile.details.cpr) !== normalized(row.details.cpr || ""))
        throw new PaymentReportingError("The booking and profile have different or missing CPR details. Verify the CPR and enter it manually for this export.", 409);
      if (row.details.cpr) cprs.set(payment.id, row.details.cpr);
    }
    return cprs;
  }

  return { metadata, read, current, write, sensitiveView, audit, reportingCprs };
}
