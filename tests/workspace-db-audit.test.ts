import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { demoWorkspace, mergeMusicians, setMusicianDeleted, type Payment, type Workspace } from "../lib/model.ts";
import { workspaceAuditChanges } from "../lib/workspace-db-audit.ts";

function base() {
  const state = demoWorkspace();
  for (const person of state.musicians) person.updatedAt = "2026-01-01T00:00:00.000Z";
  state.bookings = [{
    id: "booking", act: "Fictional group", date: "2026-06-30", dueOn: "2026-07-01", expectedMembers: 1, contactEmail: "artist@example.test",
    fee: 100000, paymentType: "Bank transfer", version: 1, members: [],
  }];
  state.payments = [{ id: "payment", musicianId: state.musicians[0].id, bookingId: "booking", kind: "Payment" } as Payment];
  state.auth = { email: "venue@example.test", passwordHash: "old" };
  return state;
}
const after = (change: (state: Workspace) => unknown, previous = base()) => {
  const next = structuredClone(previous);
  change(next);
  return workspaceAuditChanges(previous, next).map(({ action, actor, booking_id, musician_id }) => [action, actor, booking_id, musician_id]);
};

test("an unchanged save writes no audit event", () => assert.deepEqual(after(() => {}), []));

test("corrections and cancellations are written once", () => {
  const person = base().musicians[0].id;
  const previous = base();
  previous.payments[0].voidReason = "Wrong amount";
  previous.bookings![0].cancelled = true;
  assert.deepEqual(after(state => { state.payments[0].voidReason = "Wrong amount"; }), [["payment_voided", "admin", "booking", person]]);
  assert.deepEqual(after(state => { state.bookings![0].cancelled = true; }), [["booking_cancelled", "admin", "booking", undefined]]);
  assert.deepEqual(after(state => { state.payments[0].voidReason = "Voided"; }, previous), []);
});

test("venue and password changes are written without their content", () => {
  assert.deepEqual(after(state => { state.venue.phone = "00000000"; }), [["venue_changed", "admin", undefined, undefined]]);
  assert.deepEqual(after(state => { state.venue = Object.fromEntries(Object.entries(state.venue).reverse()) as Workspace["venue"]; }), []);
  assert.deepEqual(after(state => { state.auth!.passwordHash = "new"; }), [["password_changed", "admin", undefined, undefined]]);
  assert.deepEqual(after(state => { state.auth!.sessions = "new"; }), []);
});

test("a musician's own update and the venue's changes are told apart", () => {
  const [one, two] = base().musicians;
  const at = "2026-02-01T00:00:00.000Z";
  const status = { id: one.id, updatedAt: one.updatedAt };
  assert.deepEqual(after(state => { state.musicians[0].updatedAt = at; }), [["musician_changed", "admin", undefined, one.id]]);
  assert.deepEqual(after(state => Object.assign(state.musicians[0], { updatedAt: at, privacyAcknowledgement: { acknowledgedAt: at } })),
    [["musician_submitted", "musician", undefined, one.id]]);
  assert.deepEqual(after(state => setMusicianDeleted(state, status, true)), [["musician_deleted", "admin", undefined, one.id]]);
  const deleted = base();
  deleted.musicians[0].deletedAt = deleted.musicians[0].updatedAt;
  assert.deepEqual(after(state => setMusicianDeleted(state, status, false), deleted), [["musician_restored", "admin", undefined, one.id]]);
  const pair = base();
  pair.musicians[1].email = pair.musicians[0].email = "artist@example.test";
  assert.deepEqual(after(state => assert.equal(mergeMusicians(state,
    { from: one.id, into: two.id, updatedAt: one.updatedAt, email: "artist@example.test" }), null), pair),
  [["musicians_merged", "admin", undefined, one.id]]);
});

test("the database accepts every event the app writes", () => {
  const code = readFileSync("lib/workspace-db-audit.ts", "utf8");
  const sql = readFileSync("db/workspace/007_audit_actions.sql", "utf8");
  const actions = [...code.matchAll(/"([a-z]+_[a-z]+)"/g)].map(match => match[1]);
  assert.ok(actions.includes("payment_voided") && actions.includes("musicians_merged"));
  for (const action of actions) assert.ok(sql.includes(`'${action}'`), action);
});
