import assert from "node:assert/strict";
import test from "node:test";
import { bankRequestStatus, bankRequestOpen, requestBankDetails, saveBankDetails } from "../lib/bank-request.ts";
import { mailHtml } from "../lib/mail-html.ts";
import { demoWorkspace, type Payment } from "../lib/model.ts";
import { workspaceAuditChanges } from "../lib/workspace-db-audit.ts";

const now = Date.parse("2026-12-30T12:00:00Z"), link = { hash: "h1", url: "https://stagebook.example/b/abc?bank=def" };
function base() {
  const state = demoWorkspace(), person = state.musicians[0];
  Object.assign(person, { registration: "", account: "", iban: "" });
  state.payments = [];
  state.bookings = [{ id: "booking", act: "Fictional group", date: "2026-12-18", dueOn: "2027-01-01", expectedMembers: 1, contactEmail: "artist@example.test",
    fee: 100000, paymentType: "Bank transfer", version: 3, approvedVersion: 3, members: [{ id: "member", musicianId: person.id, name: person.name, email: "one@example.test" }] }];
  return state;
}

test("a musician adds a missing account once, and the booking and contract stay as they are", () => {
  const state = base();
  requestBankDetails(state, "booking", "member", link, now);
  const proof = state.bookingVerifications![0], before = structuredClone(state);
  assert.equal(state.bookingMail!.at(-1)!.to, "one@example.test");
  assert.deepEqual([proof.purpose, bankRequestOpen(state, proof, now)], ["bank", true]);
  assert.throws(() => saveBankDetails(state, proof, { registration: "12", account: "1" }, now), /four-digit/);
  assert.throws(() => saveBankDetails(state, proof, { iban: "DK0000" }, now), /valid IBAN/);
  saveBankDetails(state, proof, { registration: "1234", account: "12 34 56 78 90", cpr: "ignored" }, now);
  const booking = state.bookings![0];
  assert.deepEqual([booking.version, booking.approvedVersion], [3, 3]);
  assert.deepEqual(booking.members[0].payout, { registration: "1234", account: "1234567890", iban: "" });
  assert.equal(state.musicians[0].account, "1234567890");
  assert.deepEqual(workspaceAuditChanges(before, state).map(({ action, actor }) => [action, actor]), [["musician_submitted", "musician"]]);
  assert.throws(() => saveBankDetails(state, proof, { registration: "1234", account: "9999999999" }, now), /used or has expired/);
});

test("only the newest link works, for seven days, and not after the fee is paid", () => {
  const state = base();
  requestBankDetails(state, "booking", "member", link, now);
  assert.throws(() => requestBankDetails(state, "booking", "member", link, now + 1000), /one minute/);
  requestBankDetails(state, "booking", "member", { ...link, hash: "h2" }, now + 61_000);
  const [first, second] = state.bookingVerifications!;
  assert.deepEqual([bankRequestOpen(state, first, now + 62_000), bankRequestOpen(state, second, now + 62_000)], [false, true]);
  assert.deepEqual(state.bookingMail!.filter(({ kind }) => kind === "bank").map(({ status }) => status), ["superseded", "pending"]);
  assert.equal(bankRequestOpen(state, second, now + 8 * 86_400_000), false);
  state.bookings![0].members[0].paymentId = "payment";
  state.payments = [{ id: "payment" } as Payment];
  assert.equal(bankRequestOpen(state, second, now + 62_000), false);
  assert.throws(() => requestBankDetails(state, "booking", "member", link, now + 200_000), /already recorded as paid/);
});

test("the venue sees the last link, and the email says what it asks for", () => {
  const state = base();
  assert.equal(bankRequestStatus(state, "booking", "member"), undefined);
  requestBankDetails(state, "booking", "member", link);
  assert.equal(bankRequestStatus(state, "booking", "member")?.status, "pending");
  const html = mailHtml(state, state.bookingMail!.at(-1)!, { origin: "https://stagebook.example", attached: false });
  assert.match(html!, /Add bank details/);
  assert.match(html!, /bank=def/);
});
