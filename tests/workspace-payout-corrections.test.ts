import assert from "node:assert/strict";
import test from "node:test";
import { acceptsBookingLink, bookingLinkToken } from "../lib/booking-link-keys.ts";
import { demoWorkspace, mergeMusicians, type Payment } from "../lib/model.ts";
import { payMessage } from "../lib/pay-message.ts";
import { bankAccount } from "../lib/payout-change.ts";
import { operationalDatabase } from "../lib/workspace-db.ts";
import { openRecord, sealRecord, stateContext, type PayoutRow } from "../lib/workspace-db-codec.ts";

test("a booking link opens only with the key and purpose it was made for", () => {
  const id = "fictional-link";
  const old = bookingLinkToken("previous key", "booking", id);
  const current = bookingLinkToken("current key", "booking", id);
  assert.equal(acceptsBookingLink(id, old, "current key"), false);
  assert.equal(acceptsBookingLink(id, current, "current key"), true);
  assert.equal(acceptsBookingLink(id, current, "previous key"), false);
  assert.equal(acceptsBookingLink(id, bookingLinkToken("current key", "booking-contract", id), "current key"), false);
});

test("the message to the musician fits the bank and never ends in half a word", () => {
  assert.equal(payMessage("Copper Street", "2026-12-19"), "Copper Street 19 Dec");
  assert.equal(payMessage("Mads and the Moths", "2026-12-19"), "Mads and the 19 Dec");
  assert.equal(payMessage("Søren & Åse 🎷", "2026-05-02"), "Søren & Åse 2 May");
  for (const act of ["A", "Supercalifragilisticexpialidocious", "The Very Long Name Of A Band"])
    for (const date of ["2026-09-30", "2026-01-01", "unknown"]) assert.ok(payMessage(act, date).length <= 20);
});

test("the same bank account written two ways is not a change", () => {
  assert.equal(bankAccount({ registration: "0040", account: "440116243" }), bankAccount({ iban: "DK50 0040 0440 1162 43" }));
  assert.notEqual(bankAccount({ registration: "0040", account: "440116243" }), bankAccount({ registration: "0040", account: "440116244" }));
  assert.equal(bankAccount({ registration: "", account: "" }), "");
});

test("encrypted booking payout corrections and merges preserve the right owner and verified CPR", async t => {
  const venue = crypto.randomUUID();
  const bookingId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const paymentId = crypto.randomUUID();
  const workspaceKey = "a".repeat(64);
  const settings = {
    STAGEBOOK_WORKSPACE_KEY: workspaceKey,
    STAGEBOOK_PAYOUT_KEY: "b".repeat(64),
    STAGEBOOK_WORKSPACE_DATABASE_URL: "postgresql://stagebook_workspace_runtime_fixture:fictional@stagebook-fixture.neon.tech/workspace",
  };
  const keys = Object.keys(settings);
  const priorSettings = keys.map(name => process.env[name]);
  t.after(() => keys.forEach((name, index) => {
    if (priorSettings[index] === undefined) delete process.env[name];
    else process.env[name] = priorSettings[index];
  }));
  Object.assign(process.env, settings);
  const key = Buffer.from(workspaceKey, "hex");
  let state = demoWorkspace();
  const [original, survivor] = state.musicians;
  original.cpr = "";
  survivor.email = original.email;
  survivor.registration = survivor.account = "";
  state.musicians = [original, survivor];
  state.payments = [];
  state.bookings = [];
  const payouts = new Map<string, PayoutRow>();
  const json = (rows: unknown[]) => Response.json({ rows });
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, options?: RequestInit) => {
    const { query, params } = JSON.parse(String(options?.body));
    if (query.startsWith("SELECT venue_id, revision")) return json([
      [venue, String(state.revision), JSON.stringify(sealRecord(state, key, stateContext(venue, state.revision)))],
    ]);
    if (query.startsWith("SELECT stagebook_workspace.commit_state")) {
      assert.equal(params[0], state.revision);
      state = openRecord(JSON.parse(params[2]), key, stateContext(venue, state.revision + 1));
      for (const row of JSON.parse(params[3]) as PayoutRow[]) payouts.set(row.reference, row);
      return json([["true"]]);
    }
    if (query.startsWith("SELECT reference, musician_id")) return json(
      (JSON.parse(params[0]) as string[]).flatMap(ref => {
        const row = payouts.get(ref);
        return row ? [[ref, row.musician_id, JSON.stringify(row.envelope)]] : [];
      }),
    );
    if (query.startsWith("INSERT INTO stagebook_workspace.audit")) return json([]);
    assert.fail("Unexpected fictional database query.");
  });
  const db = operationalDatabase();
  const save = async (change: typeof state) => {
    const current = change.revision++;
    return db.write(change, current);
  };
  let draft = await save(structuredClone(state));
  const [profile] = draft.musicians;
  const oldRef = profile.sensitiveRef;
  assert.ok(oldRef);
  draft.bookings = [{
    id: bookingId, act: "Fictional group", date: "2026-06-30", dueOn: "2026-07-01", expectedMembers: 1,
    contactEmail: "artist@example.test", fee: 100000, paymentType: "Bank transfer", version: 1,
    members: [{ id: memberId, musicianId: profile.id, name: profile.name, email: profile.email, sensitiveRef: oldRef,
      payout: { cpr: "010190-1111" }, paymentId }],
  }];
  profile.cpr = "010190-1111";
  const payment = { id: paymentId, musicianId: profile.id, bookingId, memberId } as Payment;
  draft.payments = [payment];
  draft = await save(draft);
  assert.notEqual(draft.bookings![0].members[0].sensitiveRef, oldRef);
  assert.equal((await db.reportingCprs(draft, venue, [payment])).get(paymentId), "010190-1111");
  const masked = (await db.sensitiveView({ bookingId, memberId })).records[0];
  assert.equal(masked.cpr, "••••••••••");
  assert.doesNotMatch(JSON.stringify(state), /010190/);

  // A new booking warns only when the money would go to another account than last time.
  Object.assign(draft.payments[0], { kind: "Payment", paidOn: "2026-07-01", recordedAt: "2026-07-01" });
  const later = crypto.randomUUID(), laterMember = crypto.randomUUID();
  draft.bookings!.push({ ...draft.bookings![0], id: later, date: "2026-08-30",
    members: [{ id: laterMember, musicianId: profile.id, name: profile.name, email: profile.email, sensitiveRef: draft.bookings![0].members[0].sensitiveRef }] });
  draft = await save(draft);
  const changedSince = async (id: string) => (await db.sensitiveView({ bookingId: id })).records[0].changedSince;
  assert.equal(await changedSince(later), undefined);
  draft.bookings![1].members[0].payout = { registration: "9999", account: "1234567890" };
  draft = await save(draft);
  assert.equal(await changedSince(later), "2026-07-01");
  assert.equal(await changedSince(bookingId), undefined);
  draft.bookings!.pop();
  draft = await save(draft);

  draft.musicians[0].cpr = "010190-2222";
  draft = await save(draft);
  await assert.rejects(db.reportingCprs(draft, venue, [payment]), /booking and profile have different/);
  const previous = draft.bookings![0].members[0].sensitiveRef;
  assert.equal(mergeMusicians(draft, { from: original.id, into: survivor.id,
    updatedAt: draft.musicians[0].updatedAt, email: original.email }), null);
  draft = await save(draft);
  const moved = draft.bookings![0].members[0];
  assert.equal(moved.musicianId, survivor.id);
  assert.notEqual(moved.sensitiveRef, previous);
  assert.equal(payouts.get(moved.sensitiveRef!)?.musician_id, survivor.id);
  assert.equal((await db.sensitiveView({ bookingId, memberId, mode: "reveal" })).records[0].cpr, "010190-1111");
});
