import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  bookingGuestId, bookingSigningEligible, contactBookingId, isCurrentBookingMail, type BookingMail,
} from "./bookings.ts";
import { dmfConditionsVersion, today, type Invite, type Workspace } from "./model.ts";
import { operationalDatabase, WorkspaceDatabaseError } from "./workspace-db.ts";
import { icloudMailConfig, sendIcloudMail } from "./workspace-icloud-mail.ts";

const manualPrefix = "manual-contract:";
const unknown = "The mail provider did not confirm delivery. Check the original request before resending.";
const conflict = (issue: unknown) => issue instanceof WorkspaceDatabaseError && issue.code === "WORKSPACE_CONFLICT";

export function workspaceMailConfigured() {
  if (process.env.STAGEBOOK_MAIL_PROVIDER === "icloud") return Boolean(icloudMailConfig());
  if (process.env.STAGEBOOK_MAIL_PROVIDER && process.env.STAGEBOOK_MAIL_PROVIDER !== "resend") return false;
  return Boolean(process.env.STAGEBOOK_MAIL_API_KEY && process.env.STAGEBOOK_MAIL_FROM);
}

function checkMail(state: Workspace, mail: BookingMail) {
  const inviteId = mail.id.startsWith(manualPrefix) ? mail.id.slice(manualPrefix.length)
    : mail.kind === "contract" ? mail.id.slice("contract:".length) : undefined;
  const invite = inviteId && state.invites.find(entry => entry.id === inviteId);
  if (mail.id.startsWith(manualPrefix)) {
    if (!invite || invite.revoked || invite.signedAt || invite.emailSentAt || invite.expiresAt <= new Date().toISOString() ||
        invite.offer?.performerEmail !== mail.to) return { obsolete: true };
    return { invite, attachment: invite.offer?.conditionsVersion === dmfConditionsVersion };
  }
  if (mail.kind === "receipt") {
    const contract = state.contracts?.find(item => item.id === mail.id.slice("receipt:".length) &&
      !item.retentionArchived && item.offer.organizerSignedAt && item.offer.performerEmail === mail.to &&
      (item.bookingId || item.paymentId) === mail.bookingId);
    return contract ? { attachment: contract.offer.conditionsVersion === dmfConditionsVersion } : { obsolete: true };
  }
  const booking = state.bookings?.find(entry => entry.id === mail.bookingId);
  if (!booking || booking.retentionArchived || booking.sourceError || !isCurrentBookingMail(mail, booking))
    return { obsolete: true };
  if (mail.kind === "cancellation") return booking.cancelled ? { booking } : { obsolete: true };
  if (booking.cancelled) return { obsolete: true };
  if (mail.kind === "verification" && Date.now() - Date.parse(mail.createdAt) >= 30 * 60_000)
    return { obsolete: true };
  if (mail.kind === "approval" &&
      (booking.approvedVersion === booking.version || !booking.performance || booking.members.length !== booking.expectedMembers))
    return { obsolete: true };
  if (mail.kind === "reminder" && !mail.memberId &&
      (booking.date < today() || (booking.performance && booking.members.length === booking.expectedMembers)))
    return { obsolete: true };
  if (mail.kind === "contract" || (mail.kind === "reminder" && mail.memberId)) {
    const member = booking.members.find(entry => entry.id === mail.memberId);
    const agreement = invite || state.invites.find(entry => entry.id === member?.contractId);
    if (!member || !agreement || agreement.revoked || agreement.signedAt || agreement.bookingVersion !== booking.version ||
        agreement.offer?.performerEmail !== mail.to || (agreement.offer && agreement.offer.returnBy < today()))
      return { obsolete: true };
    if (!bookingSigningEligible(booking, member.id)) return { held: true };
  }
  return { booking, invite: invite || undefined, attachment: Boolean(invite && invite.offer?.conditionsVersion === dmfConditionsVersion) };
}

async function sendMail(venue: string, state: Workspace, mail: BookingMail, attachment: string | undefined) {
  if (process.env.VERCEL_ENV !== "production") {
    const allowed = (process.env.STAGEBOOK_MAIL_TEST_RECIPIENTS ?? "").toLowerCase().split(",").map(email => email.trim());
    if (!allowed.includes(mail.to.toLowerCase()))
      return { status: "failed" as const, error: "The recipient is outside the configured staging test inboxes." };
  }
  if (process.env.STAGEBOOK_MAIL_PROVIDER === "icloud") return sendIcloudMail({
    to: mail.to, replyTo: state.venue.email || undefined, subject: mail.subject, text: mail.body, attachment,
  });
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.STAGEBOOK_MAIL_API_KEY,
        "Content-Type": "application/json",
        "Idempotency-Key": createHash("sha256").update(JSON.stringify([venue, mail.id])).digest("hex"),
      },
      body: JSON.stringify({
        from: process.env.STAGEBOOK_MAIL_FROM, to: [mail.to], reply_to: state.venue.email || undefined,
        subject: mail.subject, text: mail.body,
        ...(attachment ? { attachments: [{ filename: "DMF_Standardkontrakt.pdf", content: attachment }] } : {}),
      }),
      redirect: "error", cache: "no-store", signal: AbortSignal.timeout(7000),
    });
    if (response.ok) return { status: "sent" as const };
    if (response.status === 429) return { status: "pending" as const, error: "Email delivery is rate limited. The queue will retry." };
    if ([400, 401, 403, 422].includes(response.status))
      return { status: "failed" as const, error: "The mail provider rejected the message. Check the sender and recipient settings." };
    return { status: "uncertain" as const, error: unknown };
  } catch {
    return { status: "uncertain" as const, error: unknown };
  }
}

export async function dispatchDatabaseMail(bookingId?: string, {
  maxSteps = 4, maxMs = 30_000,
}: { maxSteps?: number; maxMs?: number } = {}) {
  if (!workspaceMailConfigured()) throw new WorkspaceDatabaseError("Database email transport is not configured.", 503);
  const db = operationalDatabase();
  const delivery = { sent: 0, failed: 0 };
  const processed = new Set<string>();
  const deadline = Date.now() + maxMs;
  for (let attempt = 0; attempt < maxSteps && Date.now() < deadline; attempt++) {
    const { state, venue } = await db.current();
    const candidates = (state.bookingMail ?? []).filter(mail =>
      mail.status === "pending" && !processed.has(mail.id) && (!bookingId || mail.bookingId === bookingId));
    // Email proofs expire quickly, so deliver them first when an intake request flushes the queue.
    candidates.sort((a, b) => Number(b.kind === "verification") - Number(a.kind === "verification"));
    const candidate = candidates.find(mail => !checkMail(state, mail).held);
    if (!candidate) break;
    const review = checkMail(state, candidate);
    let attachment: string | undefined;
    if (review.attachment) {
      const pdf = await readFile(process.cwd() + "/public/legal/DMF_Standardkontrakt.pdf");
      if (createHash("sha256").update(pdf).digest("hex") !== "ce401558fa30f68634b5dc7a19e49e22b88a682a4bc96bdae5547a191774a64d")
        throw new WorkspaceDatabaseError("The DMF attachment could not be verified.", 503);
      attachment = pdf.toString("base64");
    }
    candidate.status = review.obsolete ? "superseded" : "uncertain";
    candidate.error = review.obsolete ? "This request is no longer current." : unknown;
    const expected = state.revision++;
    try {
      // Persist the claim before sending. A crash leaves an explicitly uncertain entry.
      await db.write(state, expected);
    } catch (issue) {
      if (conflict(issue)) continue;
      throw issue;
    }
    processed.add(candidate.id);
    if (review.obsolete) continue;
    const outcome = await sendMail(venue, state, candidate, attachment);
    if (outcome.status === "sent") delivery.sent++;
    else delivery.failed++;
    for (let retry = 0; retry < 4; retry++) {
      const current = await db.current();
      const mail = current.state.bookingMail?.find(entry => entry.id === candidate.id);
      if (!mail || mail.status !== "uncertain") break;
      mail.status = outcome.status;
      mail.error = outcome.error;
      if (outcome.status === "sent") {
        mail.sentAt = new Date().toISOString();
        mail.body = "";
        const booking = current.state.bookings?.find(entry => entry.id === mail.bookingId);
        if (mail.kind === "invitation" && booking && isCurrentBookingMail(mail, booking)) booking.inviteSentAt = mail.sentAt;
        const id = mail.id.startsWith(manualPrefix) ? mail.id.slice(manualPrefix.length) : mail.id.slice("contract:".length);
        const invite = mail.kind === "contract" && current.state.invites.find(entry => entry.id === id);
        if (invite) invite.emailSentAt = mail.sentAt;
      }
      const previous = current.state.revision++;
      try {
        await db.write(current.state, previous);
        break;
      } catch (issue) {
        if (!conflict(issue)) throw issue;
      }
    }
  }
  const { state } = await db.current();
  const morePending = state.bookingMail?.some(mail => mail.status === "pending" && !processed.has(mail.id) &&
    (!bookingId || mail.bookingId === bookingId) && !checkMail(state, mail).held) ?? false;
  return { state, delivery, morePending };
}

export async function queueDatabaseInvitations(links: { id: string; url: string }[]) {
  if (!workspaceMailConfigured()) throw new WorkspaceDatabaseError("Database email transport is not configured.", 503);
  const db = operationalDatabase();
  const { state } = await db.current();
  state.bookingMail ??= [];
  let changed = false;
  for (const link of links) {
    const invite = state.invites.find(entry => entry.id === link.id && !entry.revoked && !entry.signedAt);
    if (!invite || !invite.offer?.performerEmail || invite.bookingId) continue;
    const existing = state.bookingMail.find(entry => entry.id === manualPrefix + invite.id);
    if (existing || invite.emailSentAt) continue;
    state.bookingMail.push({
      id: manualPrefix + invite.id, bookingId: invite.paymentId || invite.id, to: invite.offer.performerEmail,
      subject: "Review and sign your Stagebook agreement", body: "Open your private agreement:\n" + link.url,
      kind: "contract", status: "pending", createdAt: new Date().toISOString(),
    });
    changed = true;
  }
  if (changed) {
    const expected = state.revision++;
    await db.write(state, expected);
  }
  return dispatchDatabaseMail();
}

export async function queueDatabaseReminders(links: {
  booking: (id: string) => string;
  contract: (invite: Invite) => string;
}) {
  const db = operationalDatabase();
  const { state } = await db.current();
  const now = new Date();
  const day = today();
  const yesterday = now.getTime() - 86_400_000;
  const entries = state.bookingMail ??= [];
  const existing = new Set(entries.map(mail => mail.id));
  const tooSoon = (previous?: BookingMail) => previous &&
    (previous.status !== "sent" || Date.parse(previous.sentAt || previous.createdAt) > yesterday);
  let changed = false;
  function queue(mail: Omit<BookingMail, "kind" | "status" | "createdAt">) {
    if (existing.has(mail.id)) return;
    existing.add(mail.id);
    entries.push({ ...mail, kind: "reminder", status: "pending", createdAt: now.toISOString() });
    changed = true;
  }
  for (const booking of state.bookings ?? []) {
    if (booking.cancelled || booking.retentionArchived || booking.sourceError || !booking.date ||
        Date.parse(booking.date + "T12:00:00Z") - now.getTime() > 7 * 86_400_000) continue;
    const history = entries.filter(mail => mail.bookingId === booking.id && isCurrentBookingMail(mail, booking));
    if (booking.approvedVersion !== booking.version && booking.contractsVersion !== booking.version) {
      if (booking.date < day || (booking.performance && booking.members.length === booking.expectedMembers)) continue;
      if (tooSoon(history.findLast(mail => !mail.memberId && ["invitation", "reminder"].includes(mail.kind)))) continue;
      const version = booking.sourceVersion || 1;
      queue({
        id: "reminder:" + booking.id + ":" + version + ":" + day, bookingId: booking.id, sourceVersion: version,
        to: booking.contactEmail, subject: "Registration reminder · " + booking.act + " · " + booking.date,
        body: "Share this booking with the musicians:\n" + links.booking(bookingGuestId(booking)) +
          "\n\nComplete the show details using your private contact link:\n" + links.booking(contactBookingId(booking)),
      });
      continue;
    }
    for (const member of booking.members) {
      if (!bookingSigningEligible(booking, member.id)) continue;
      const invite = state.invites.find(entry => entry.id === member.contractId && !entry.revoked && !entry.signedAt);
      if (!invite?.offer || invite.offer.returnBy < day || tooSoon(history.findLast(mail =>
        mail.memberId === member.id && ["contract", "reminder"].includes(mail.kind)))) continue;
      queue({
        id: "sign-reminder:" + invite.id + ":" + day, bookingId: booking.id, memberId: member.id,
        to: member.email, subject: "Please sign your contract · " + booking.act + " · " + booking.date,
        body: "Please review and sign your agreement by " + invite.offer.returnBy + ".\n\n" + links.contract(invite),
      });
    }
  }
  if (changed) {
    const expected = state.revision++;
    await db.write(state, expected);
  }
}
