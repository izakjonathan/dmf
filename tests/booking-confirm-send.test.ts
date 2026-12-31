import test from "node:test";
import assert from "node:assert/strict";
import {
  approveBooking, bookingOverview, bookingSigningEligible, bookingStage, confirmBooking,
  confirmTentativeBooking, pendingReason, releaseCompanyContracts, sendBookingContracts, type Booking,
} from "../lib/bookings.ts";
import { changeBooking } from "../lib/booking-changes.ts";
import { today } from "../lib/basics.ts";
import { demoWorkspace } from "../lib/model.ts";
import { startClock } from "./show-clock.ts";
startClock();

const signing = (id: string) => ({ hash: id, url: "https://example.com/" + id });
const day = (days: number) => new Date(Date.parse(today() + "T12:00:00Z") + days * 864e5).toISOString().slice(0, 10);
const url = (id: string) => "https://example.com/b/" + id;

function fixture(extra: Partial<Booking> = {}) {
  const state = demoWorkspace();
  state.venue.phone = "+4512345678";
  const booking: Booking = {
    id: crypto.randomUUID(), date: today(), act: "Sofie Lund Trio", contactEmail: "contact@example.test",
    expectedMembers: 2, fee: 315000, paymentType: "Bank transfer", dueOn: today(), version: 1, sourceVersion: 1,
    artistFirst: true, companyFirst: true,
    members: state.musicians.slice(0, 2).map((m) => ({ id: crypto.randomUUID(), musicianId: m.id, name: m.name, email: m.email })),
    performance: { start: "21:00", end: "00:00", sets: 2, minutesPerSet: 45, requests: "" },
    ...extra,
  };
  state.bookings = [booking];
  state.bookingMail = [];
  return { state, booking };
}

test("a pencilled booking is shown but sends nothing until it is confirmed with one action", () => {
  const { state, booking } = fixture({ tentative: true, members: [], performance: undefined });
  assert.deepEqual(bookingStage(state, booking), {
    label: "Not confirmed", action: "book", reason: "Pencilled in. Confirm the booking to email the band.",
  });
  assert.equal(state.bookingMail!.length, 0);
  // Changing or cancelling it never emails anyone.
  assert.equal(changeBooking(state, booking.id, "amendment", {
    version: 1, by: "Venue", reason: "Moved", notify: true, act: "Sofie Lund Trio", date: today(), dueOn: today(),
    fee: 320000, contactName: "Contact", contactEmail: "contact@example.test", contactPhone: "",
  }, url, false), false);
  assert.equal(state.bookingMail!.length, 0);

  confirmTentativeBooking(state, booking.id, { by: "Venue" }, url);
  assert.equal(booking.tentative, undefined);
  assert.ok(booking.bookedAt);
  const invitations = state.bookingMail!.filter((mail) => mail.kind === "invitation");
  assert.equal(invitations.length, 1);
  assert.equal(invitations[0].to, "contact@example.test");
  assert.throws(() => confirmTentativeBooking(state, booking.id, { by: "Venue" }, url), /already confirmed/);
  assert.notEqual(bookingStage(state, booking).action, "book");
});

test("a pencilled booking in the past must be moved before it can be confirmed", () => {
  const { state, booking } = fixture({ tentative: true, date: "2020-01-01" });
  assert.throws(() => confirmTentativeBooking(state, booking.id, { by: "Venue" }, url), /today or later/);
  assert.equal(pendingReason(state, booking, booking.members[0]), "Booking not confirmed");
});

test("after the venue signs, contracts go out only when the venue presses Send contracts", () => {
  const { state, booking } = fixture();
  assert.throws(() => sendBookingContracts(state, booking.id, "Venue", signing), /Sign the contract/);
  approveBooking(state, booking.id, { signer: "Venue Owner", accepted: true, fee: 315000, dueOn: today() }, signing);
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 0);
  assert.equal(bookingStage(state, booking).action, "send");
  assert.equal(bookingOverview(state)[0].members[0].signatureStatus, "Ready to send");
  assert.equal(bookingSigningEligible(booking, booking.members[0].id), false);

  sendBookingContracts(state, booking.id, "Venue", signing);
  assert.equal(state.bookingMail!.filter((mail) => mail.kind === "contract").length, 2);
  assert.equal(booking.contractsSentVersion, booking.version);
  assert.ok(booking.members.every((member) => bookingSigningEligible(booking, member.id)));
  assert.throws(() => sendBookingContracts(state, booking.id, "Venue", signing), /already sent/);
  assert.notEqual(bookingStage(state, booking).action, "send");
});

test("the venue picks who gets a contract now, and the rest get theirs later or when they have played", () => {
  const { state, booking } = fixture();
  const [first, second] = booking.members;
  const contracts = () => state.bookingMail!.filter((mail) => mail.kind === "contract").length;
  approveBooking(state, booking.id, { signer: "Venue Owner", accepted: true, fee: 315000, dueOn: today() }, signing);
  assert.throws(() => sendBookingContracts(state, booking.id, "Venue", signing, [crypto.randomUUID()]), /lineup changed/);
  assert.equal(contracts(), 0);

  sendBookingContracts(state, booking.id, "Venue", signing, [first.id]);
  assert.equal(contracts(), 1);
  assert.equal(bookingSigningEligible(booking, first.id), true);
  assert.equal(bookingSigningEligible(booking, second.id), false);
  assert.equal(bookingOverview(state)[0].members[1].signatureStatus, "Ready to send");
  assert.throws(() => sendBookingContracts(state, booking.id, "Venue", signing, [first.id]), /already sent/);

  const later = structuredClone(state);
  sendBookingContracts(later, booking.id, "Venue", signing, [second.id]);
  assert.equal(later.bookingMail!.filter((mail) => mail.kind === "contract").length, 2);
  assert.throws(() => sendBookingContracts(later, booking.id, "Venue", signing), /already sent/);

  // Nobody pressed Send again: recording that both played sends the last contract.
  confirmBooking(state, booking.id, { by: "Staff", note: "", members: booking.members.map(({ id }) => ({ id, status: "played" })) });
  releaseCompanyContracts(state, booking, signing);
  assert.equal(contracts(), 2);
  assert.equal(bookingSigningEligible(booking, second.id), true);
});

test("contracts left for later stay on the venue's list until the show, when attendance comes first", () => {
  const { state, booking } = fixture({ date: day(3), dueOn: day(3) });
  approveBooking(state, booking.id, { signer: "Venue Owner", accepted: true, fee: 315000, dueOn: day(3) }, signing);
  sendBookingContracts(state, booking.id, "Venue", signing, [booking.members[0].id]);
  const stage = bookingStage(state, booking);
  assert.equal(stage.action, "send");
  assert.equal("reason" in stage && stage.reason, "One contract is not sent yet.");
  booking.date = today();
  assert.equal(bookingStage(state, booking).action, "confirm");
});

test("a musician who signed before the show can still be recorded as absent and is not paid", () => {
  const { state, booking } = fixture();
  approveBooking(state, booking.id, { signer: "Venue Owner", accepted: true, fee: 315000, dueOn: today() }, signing);
  sendBookingContracts(state, booking.id, "Venue", signing);
  state.contracts = state.invites.map((invite) => ({
    id: invite.id, bookingId: booking.id, bookingVersion: booking.version, musicianId: invite.musicianId!,
    memberId: invite.memberId, offer: invite.offer!, performer: invite.performer!,
    performerSigner: invite.performer!.name, performerSignedAt: new Date(Date.now() - 60000).toISOString(),
  }));
  const [played, absent] = booking.members;
  assert.equal(pendingReason(state, booking, played), "Performance confirmation needed");
  confirmBooking(state, booking.id, {
    by: "Staff", note: "One musician was ill",
    members: [{ id: played.id, status: "played" }, { id: absent.id, status: "absent" }],
  });
  assert.equal(pendingReason(state, booking, played), "Ready to pay");
  assert.equal(pendingReason(state, booking, absent), "Artist absent");
  // A mistake can be put right until the fee is paid, also after the musicians have signed.
  const correct = (first: string, second: string) => confirmBooking(state, booking.id, {
    by: "Staff", note: "Corrected", members: [{ id: played.id, status: first }, { id: absent.id, status: second }],
  });
  for (const contract of state.contracts) contract.performerSignedAt = new Date(Date.now() + 60000).toISOString();
  correct("absent", "played");
  assert.equal(pendingReason(state, booking, played), "Artist absent");
  assert.equal(pendingReason(state, booking, absent), "Ready to pay");
  absent.paymentId = "paid";
  assert.throws(() => correct("played", "absent"), /paid musician cannot be changed/);
  correct("played", "played");
});
