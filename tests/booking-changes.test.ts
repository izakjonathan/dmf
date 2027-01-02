import assert from "node:assert/strict";
import test from "node:test";
import { nextPaymentDay } from "../lib/booking-change-rules.ts";
import { changeBooking } from "../lib/booking-changes.ts";
import { bookingGuestId, bookingStage, contactBookingId, type Booking } from "../lib/bookings.ts";
import { demoWorkspace, type Workspace } from "../lib/model.ts";

const link = (id: string) => `https://example.test/b/${id}`;
const date = "2099-06-08";
const by = "Fictional Venue Booker";
const reason = "Internal reason for changing the booking";
const previousContact = "initial@example.test";
const contactEmail = "new-contact@example.test";
const musicianEmail = "fictional-musician@example.test";

function beforeChange() {
  const state = demoWorkspace();
  const booking: Booking = {
    id: crypto.randomUUID(), date, act: "Fictional Quartet", contactEmail: previousContact,
    contactName: "Initial Contact", contactPhone: "+45 11111111", fee: 315000,
    dueOn: nextPaymentDay(date), expectedMembers: 1, paymentType: "Bank transfer",
    version: 3, sourceVersion: 4, artistFirst: true, companyFirst: true, approvedVersion: 3, contractsVersion: 3,
    performance: { start: "20:00", end: "21:30", sets: 2, minutesPerSet: 35, requests: "" },
    operations: { ticketPrice: 75 },
    members: [{ id: crypto.randomUUID(), musicianId: state.musicians[0].id,
      email: musicianEmail, name: "Fictional Member", contractId: "previous-contract" }],
  };
  state.bookings = [booking];
  state.invites = [{ id: "previous-contract", hash: "fictional-hash", expiresAt: "2099-06-10T00:00:00Z", bookingId: booking.id,
    bookingVersion: booking.version }];
  state.contracts = [{ id: "historical-contract", bookingId: booking.id, bookingVersion: 2 }] as Workspace["contracts"];
  state.bookingVerifications = [{ id: "verification", bookingId: booking.id, email: previousContact,
    hash: "fictional-verification", expiresAt: "2099-06-10T00:00:00Z" }];
  state.bookingMail = [
    { id: "prior-invitation", bookingId: booking.id, to: previousContact, kind: "invitation", status: "pending",
      body: "Old private link", subject: "Invitation", createdAt: "2099-06-01T10:00:00Z" },
    { id: "receipt:historical-contract", bookingId: booking.id, to: musicianEmail, kind: "receipt", status: "pending",
      body: "Historical receipt link", subject: "Receipt", createdAt: "2099-06-01T10:00:00Z" },
  ];
  const data = {
    version: booking.version, by, reason, notify: true, act: "Fictional Quartet",
    date: "2099-06-10", dueOn: "2099-06-12", fee: 320000, ticketPrice: 7500,
    contactName: "Fictional Contact", contactEmail, contactPhone: "",
  };
  return { state, booking, data };
}

test("a fee is due on the first working day after the show, past weekends and Danish public holidays", () => {
  const due: [string, string, string][] = [
    ["2027-01-13", "2027-01-14", "an ordinary Wednesday"],
    ["2027-01-15", "2027-01-18", "a Friday"],
    ["2026-12-31", "2027-01-04", "New Year's Eve, then a weekend"],
    ["2026-12-23", "2026-12-24", "Christmas Eve is not a public holiday"],
    ["2026-12-24", "2026-12-28", "Christmas, then a weekend"],
    ["2027-03-24", "2027-03-30", "the day before Maundy Thursday"],
    ["2027-05-05", "2027-05-07", "the day before Ascension"],
    ["2027-05-14", "2027-05-18", "the Friday before Whitsun"],
    ["2024-03-27", "2024-04-02", "Easter in another year"],
    ["2026-04-01", "2026-04-07", "Easter in another year"],
  ];
  for (const [show, expected, why] of due) assert.equal(nextPaymentDay(show), expected, why);
});

test("amending terms preserves historical receipts and replaces active registration and signing access", () => {
  const { state, booking, data } = beforeChange();
  const oldGuest = bookingGuestId(booking);
  const oldContact = contactBookingId(booking);
  const signedBeforeChange = structuredClone(state.contracts);
  changeBooking(state, booking.id, "amendment", {
    ...data, schedule: { start: "20:30", end: "22:00", expectedStart: "20:00", expectedEnd: "21:30" },
  }, link, true);

  assert.notEqual(bookingGuestId(booking), oldGuest);
  assert.notEqual(contactBookingId(booking), oldContact);
  assert.equal(booking.linkKeyVersion, 2);
  assert.equal(booking.version, 4);
  assert.equal(booking.approvedVersion, undefined);
  assert.equal(booking.performance?.start, "20:30");
  assert.equal(booking.members[0].contractId, undefined);
  assert.equal(state.invites[0].revoked, true);
  assert.ok(state.bookingVerifications![0].usedAt);
  assert.deepEqual(state.contracts, signedBeforeChange);
  assert.deepEqual(booking.changes?.[0].fields, ["Performance times", "Date", "Fee per musician", "Payment due date", "Booking contact"]);
  assert.equal(state.bookingMail![0].status, "superseded");
  assert.equal(state.bookingMail![0].body, "");
  assert.equal(state.bookingMail![1].status, "pending");

  const notices = state.bookingMail!.filter(mail => mail.kind === "amendment");
  assert.deepEqual(notices.map(mail => mail.to), [contactEmail, musicianEmail]);
  assert.ok(notices.every(mail => mail.body.includes(link(bookingGuestId(booking))) && !mail.body.includes(reason)));
  assert.ok(notices[0].body.includes(link(contactBookingId(booking))));
  assert.ok(!notices[1].body.includes(link(contactBookingId(booking))));
  assert.ok(notices.every(mail => !/\d{4}-\d{2}-\d{2}/.test(mail.subject + mail.body.replace(/https?:\S+/g, ""))), "dates are written out");
});

test("cancellation closes the booking while keeping previous signed copies and queuing one notice per email", () => {
  const { state, booking, data } = beforeChange();
  booking.contactEmail = musicianEmail;
  changeBooking(state, booking.id, "cancellation", { ...data, confirmed: true }, link, true);
  assert.equal(bookingStage(state, booking).label, "Cancelled");
  assert.equal(state.contracts?.length, 1);
  const notices = state.bookingMail!.filter(mail => mail.kind === "cancellation");
  assert.equal(notices.length, 1);
  assert.equal(notices[0].to, musicianEmail);
  assert.match(notices[0].body, /has been cancelled/);
  assert.doesNotMatch(notices[0].body, /https:|Internal reason/);
  assert.throws(() => changeBooking(state, booking.id, "cancellation", { ...data, confirmed: true }, link, true), /has been cancelled/);
});

test("cancellation and amendments guard against stale data, invalid schedules, attendance, payments and unreconciled ticket sales", () => {
  const { state, booking, data } = beforeChange();
  const original = structuredClone(state);
  assert.throws(() => changeBooking(state, booking.id, "amendment", { ...data, version: 2 }, link, true), /booking changed/);
  assert.throws(() => changeBooking(state, booking.id, "amendment", { ...data, dueOn: date }, link, true), /due date/);
  assert.throws(() => changeBooking(state, booking.id, "amendment", {
    ...data, schedule: { start: "20:45", end: "21:30", expectedStart: "20:00", expectedEnd: "21:30" },
  }, link, true), /sets must fit/);
  assert.deepEqual(state, original);
  booking.members[0].attendance = "played";
  assert.throws(() => changeBooking(state, booking.id, "amendment", data, link, true), /Attendance is already recorded/);
  delete booking.members[0].attendance;
  const recorded = state.payments[0];
  state.payments.push({ ...recorded, bookingId: booking.id });
  assert.throws(() => changeBooking(state, booking.id, "amendment", data, link, true), /recorded payment/);
  state.payments.pop();
  booking.operations!.entranceIncome = "150,50";
  booking.operations!.ticketPrice = "75,00";
  assert.throws(() => changeBooking(state, booking.id, "amendment", data, link, true), /Ticket sales/);
  assert.throws(() => changeBooking(state, booking.id, "cancellation", { ...data, confirmed: true }, link, true), /Ticket sales/);
  changeBooking(state, booking.id, "amendment", { ...data, date, notify: false }, link, true);
  assert.equal(booking.operations?.entranceIncome, "150,50");
  assert.equal(booking.operations?.ticketPrice, "75,00");
  assert.equal(state.bookingMail!.length, 2);
});

test("venue-set show times can be amended before the band submits a schedule", () => {
  const { state, booking, data } = beforeChange();
  delete booking.performance;
  booking.slot = { start: "19:00", end: "21:00" };
  changeBooking(state, booking.id, "amendment", {
    ...data, schedule: { start: "19:30", end: "22:00", expectedStart: "19:00", expectedEnd: "21:00" },
  }, link, true);
  assert.deepEqual(booking.slot, { start: "19:30", end: "22:00" });
  assert.equal(booking.performance, undefined);
  assert.ok(booking.changes?.[0].fields.includes("Performance times"));
});

test("an amendment cannot overwrite venue times that changed in the meantime", () => {
  const { state, booking, data } = beforeChange();
  delete booking.performance;
  booking.slot = { start: "19:00", end: "21:00" };
  assert.throws(() => changeBooking(state, booking.id, "amendment", {
    ...data, schedule: { start: "19:30", end: "22:00", expectedStart: "18:00", expectedEnd: "21:00" },
  }, link, true), /performance times changed/i);
});
