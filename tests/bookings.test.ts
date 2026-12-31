import test from "node:test";
import assert from "node:assert/strict";
import {
  approveBooking,
  bookingStage,
  bookingRegistrationExpired,
  countersignBooking,
  issueBookingContracts,
  resolveBookingException,
  bookingContractStatus,
  reopenBooking,
  confirmBooking,
  markBookingsPaid,
  pendingReason,
  type Booking,
} from "../lib/bookings.ts";
import { today } from "../lib/basics.ts";
import { demoWorkspace } from "../lib/model.ts";
import { setClock, startClock, lateEvening } from "./show-clock.ts";
startClock();
function fixture() {
  const state = demoWorkspace();
  state.venue.phone = "+4512345678";
  const booking: Booking = {
    id: crypto.randomUUID(),
    date: today(),
    act: "Sofie Lund Trio",
    contactEmail: state.musicians[0].email,
    expectedMembers: 2,
    fee: 315000,
    paymentType: "Bank transfer",
    dueOn: today(),
    version: 1,
    members: state.musicians.slice(0, 2).map((m) => ({
      id: crypto.randomUUID(),
      musicianId: m.id,
      name: m.name,
      email: m.email,
    })),
    performance: {
      start: "21:00",
      end: "00:00",
      sets: 2,
      minutesPerSet: 45,
      requests: "Microphone",
    },
  };
  state.bookings = [booking];
  return { state, booking };
}
test("registration expires on Copenhagen day +1 for a complete lineup and +7 otherwise", () => {
  const { booking } = fixture();
  booking.date = "2026-12-29";
  assert.equal(bookingRegistrationExpired(booking, "2026-12-29"), false);
  assert.equal(bookingRegistrationExpired(booking, "2026-12-30"), true);
  const incomplete = { ...booking, members: booking.members.slice(0, 1) };
  assert.equal(bookingRegistrationExpired(incomplete, "2027-01-04"), false);
  assert.equal(bookingRegistrationExpired(incomplete, "2027-01-05"), true);
  assert.equal(bookingRegistrationExpired({ ...incomplete, performance: undefined, expectedMembers: 1 }, "2026-12-30"), false);
  assert.equal(bookingRegistrationExpired({ ...incomplete, date: "2026-02-30" }, "2026-02-01"), true);
  assert.equal(bookingRegistrationExpired({ ...incomplete, date: "2026-10-24" }, "2026-10-30"), false);
  assert.equal(bookingRegistrationExpired({ ...incomplete, date: "2026-10-24" }, "2026-10-31"), true);
});

function approve(state: ReturnType<typeof demoWorkspace>, booking: Booking) {
  return approveBooking(
    state,
    booking.id,
    { signer: "Venue Owner", accepted: true, fee: 315000, dueOn: today() },
    (id) => ({ hash: id, url: "https://example.com/" + id }),
  );
}
function sign(state: ReturnType<typeof demoWorkspace>, booking: Booking) {
  state.contracts = state.invites
    .filter((i) => i.bookingId === booking.id)
    .map((i) => ({
      id: i.id,
      bookingId: booking.id,
      bookingVersion: booking.version,
      musicianId: i.musicianId!,
      memberId: i.memberId,
      offer: i.offer!,
      performer: i.performer!,
      performerSigner: i.performer!.name,
      performerSignedAt: new Date().toISOString(),
    }));
}
test("company approval creates individual immutable agreements and queues each email once", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  assert.equal(state.invites.length, 2);
  assert.equal(state.bookingMail?.length, 2);
  assert.equal(state.invites[0].offer?.start, "21:00");
  assert.equal(state.invites[0].offer?.fee, 315000);
  assert.equal(state.invites[0].offer?.artistPerformance, false);
  assert.throws(() => approve(state, booking), /already approved/);
  assert.equal(state.bookingMail?.length, 2);
  booking.performance!.start = "22:00";
  assert.equal(state.invites[0].offer?.start, "21:00");
});
test("approval waits for the complete lineup and schedule", () => {
  const { state, booking } = fixture();
  booking.expectedMembers = 3;
  assert.throws(() => approve(state, booking), /Every expected musician/);
  booking.expectedMembers = 2;
  booking.performance = undefined;
  assert.throws(() => approve(state, booking));
  assert.equal(state.invites.length, 0);
});
test("signed and performed bookings enter the queue, and only processed payments enter history", () => {
  const { state, booking } = fixture();
  const count = state.payments.length;
  approve(state, booking);
  assert.equal(state.payments.length, count);
  assert.equal(
    pendingReason(state, booking, booking.members[0]),
    "Artist signature needed",
  );
  sign(state, booking);
  assert.equal(
    pendingReason(state, booking, booking.members[0]),
    "Performance confirmation needed",
  );
  confirmBooking(state, booking.id, {
    by: "Night Employee",
    members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  });
  assert.equal(
    pendingReason(state, booking, booking.members[0]),
    "Ready to pay",
  );
  const input = {
    by: "Venue Owner",
    paidOn: today(),
    members: booking.members.map((m) => ({
      bookingId: booking.id,
      memberId: m.id,
    })),
  };
  markBookingsPaid(state, input);
  assert.equal(state.payments.length, count + 2);
  assert.ok(
    state.payments
      .slice(-2)
      .every(
        (p) =>
          p.amount === 315000 &&
          p.paymentType === "Bank transfer" &&
          p.bookingId === booking.id,
      ),
  );
  assert.equal(pendingReason(state, booking, booking.members[0]), "Paid");
  assert.throws(() => markBookingsPaid(state, input), /no longer ready/);
  assert.equal(state.payments.length, count + 2);
});
test("a partial band payment fails atomically if any selected musician is not ready", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  sign(state, booking);
  confirmBooking(state, booking.id, {
    by: "Night Employee",
    note: "Second musician absent",
    members: booking.members.map((m, i) => ({
      id: m.id,
      status: i ? "absent" : "played",
    })),
  });
  const count = state.payments.length;
  assert.throws(
    () =>
      markBookingsPaid(state, {
        by: "Owner",
        paidOn: today(),
        members: booking.members.map((m) => ({
          bookingId: booking.id,
          memberId: m.id,
        })),
      }),
    /no longer ready/,
  );
  assert.equal(state.payments.length, count);
  assert.ok(booking.members.every((m) => !m.paymentId));
});
test("future dates, stale lineups, missing exception notes and cancelled bookings cannot be confirmed", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  const input = {
    by: "Employee",
    members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  };
  booking.date = "2099-01-01";
  assert.throws(() => confirmBooking(state, booking.id, input), /on its date/);
  booking.date = today();
  assert.throws(
    () =>
      confirmBooking(state, booking.id, {
        ...input,
        members: input.members.slice(1),
      }),
    /lineup changed/,
  );
  assert.throws(
    () =>
      confirmBooking(state, booking.id, {
        ...input,
        members: input.members.map((m) => ({ ...m, status: "issue" })),
      }),
    /Describe/,
  );
  booking.cancelled = true;
  assert.throws(() => confirmBooking(state, booking.id, input), /cancelled/);
});
test("attendance opens when the show starts, also for a show after midnight", () => {
  const { state, booking } = fixture();
  booking.companyFirst = booking.artistFirst = true;
  const confirm = () => confirmBooking(state, booking.id, {
    by: "Employee", members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  });
  setClock("2026-12-07T19:59:00Z");
  assert.throws(confirm, /opens when the show starts, at 21:00/);
  booking.performance!.start = "00:30";
  setClock(lateEvening);
  assert.throws(confirm, /at 00:30/);
  setClock("2026-12-07T23:30:00Z");
  confirm();
  assert.ok(booking.confirmedAt);
  setClock(lateEvening);
});
test("a payment says what the booking is really waiting for", () => {
  const { state, booking } = fixture();
  booking.companyFirst = booking.artistFirst = true;
  const status = () => pendingReason(state, booking, booking.members[0]);
  assert.equal(status(), "Needs your signature");
  booking.expectedMembers = 3;
  assert.equal(status(), "Waiting for registrations");
  booking.performance = undefined;
  assert.equal(status(), "Waiting for the band’s details");
});
test("a revised or invalid booking holds payments even with a previous signature", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  sign(state, booking);
  booking.version++;
  assert.equal(
    pendingReason(state, booking, booking.members[0]),
    "Needs your signature",
  );
  booking.sourceError = "Invalid input";
  assert.equal(
    pendingReason(state, booking, booking.members[0]),
    "Booking needs attention",
  );
});
test("older Cash or MobilePay choices still become bank transfers in the agreement and the payment", () => {
  const { state, booking } = fixture();
  booking.members[0].paymentType = "Cash";
  booking.members[1].paymentType = "Mobilepay";
  approve(state, booking);
  assert.equal(state.invites[0].offer?.paymentType, "Bank transfer");
  assert.equal(state.invites[1].offer?.paymentType, "Bank transfer");
  sign(state, booking);
  confirmBooking(state, booking.id, {
    by: "Employee",
    members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  });
  booking.paymentType = "Bank transfer";
  markBookingsPaid(state, {
    by: "Owner",
    paidOn: today(),
    members: booking.members.map((m) => ({
      bookingId: booking.id,
      memberId: m.id,
    })),
  });
  assert.deepEqual(
    state.payments.slice(-2).map((p) => p.paymentType),
    ["Bank transfer", "Bank transfer"],
  );
});

test("booking corrections retain completed attendance and archive prior signatures", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  sign(state, booking);
  confirmBooking(state, booking.id, {
    by: "Staff Person",
    note: "",
    members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  });
  assert.equal(bookingContractStatus(state, booking), "All contracts signed");
  reopenBooking(state, booking.id, {
    memberId: booking.members[1].id,
    reason: "Incorrect performer in roster",
  });
  assert.equal(booking.members[0].attendance, "played");
  assert.equal(booking.confirmedBy, "Staff Person");
  assert.equal(state.contracts?.length, 2);
  assert.equal(
    bookingContractStatus(state, booking),
    "Waiting for booking details",
  );
});

test("a payment waits when the booking needs attention or was already paid by hand", () => {
  const { state, booking } = fixture();
  approve(state, booking);
  sign(state, booking);
  confirmBooking(state, booking.id, {
    by: "Staff Person",
    members: booking.members.map((m) => ({ id: m.id, status: "played" })),
  });
  const member = booking.members[0];
  const status = () => pendingReason(state, booking, member);
  booking.sourceError = "Incomplete row";
  assert.equal(status(), "Booking needs attention");
  delete booking.sourceError;
  state.payments.push({
    ...state.payments[0],
    kind: "Payment",
    musicianId: member.musicianId,
    band: booking.act,
    performedOn: booking.date,
  });
  assert.equal(status(), "Manual payment needs reconciliation");
});

test("an absent performer cannot block a signed colleague or receive their payment", () => {
  const { state, booking } = fixture();
  booking.artistFirst = true;
  issueBookingContracts(state, booking, booking, (id) => ({
    hash: id,
    url: id,
  }));
  sign(state, booking);
  assert.equal(bookingStage(state, booking).action, "confirm");
  confirmBooking(state, booking.id, {
    by: "Staff",
    note: "Second musician absent",
    members: booking.members.map((m, i) => ({
      id: m.id,
      status: i ? "absent" : "played",
    })),
  });
  assert.equal(bookingStage(state, booking).action, "sign");
  countersignBooking(state, booking, "Owner", (id) => id);
  assert.equal(
    state.bookingMail!.filter((m) => m.kind === "receipt").length,
    1,
  );
  assert.equal(bookingStage(state, booking).action, "pay");
  markBookingsPaid(state, {
    by: "Owner",
    paidOn: today(),
    members: [{ bookingId: booking.id, memberId: booking.members[0].id }],
  });
  assert.equal(bookingStage(state, booking).label, "Needs attention");
  resolveBookingException(state, booking.id, {
    memberId: booking.members[1].id,
    by: "Owner",
    reason: "Handled separately",
    accepted: true,
  });
  const stage = bookingStage(state, booking);
  assert.equal(stage.label, "Complete");
  assert.equal(booking.members[1].paymentId, undefined);
  assert.equal(
    state.contracts!.filter((c) => c.offer.organizerSignedAt).length,
    1,
  );
});

