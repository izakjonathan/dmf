import test from "node:test";
import assert from "node:assert/strict";
import { calendarAttendance, calendarMemberAttendanceLocked, calendarClock, calendarDays, calendarNextSet, calendarSpotlight, type CalendarBooking } from "../lib/calendar-view.ts";
import { deriveBookingStage } from "../lib/booking-stage.ts";

const day = "2026-12-07";
const ready = deriveBookingStage({
  cancelled: false, invited: true, registered: 1, expected: 1, scheduled: true, fee: 10000,
  issued: true, signed: 0, signatureTarget: 1, legacyApproval: false, venueSigned: false,
  confirmed: false, canConfirm: true, paymentStates: ["Artist signature needed"],
});
function act(name: string, start?: string, end?: string, extra?: Partial<CalendarBooking>) {
  return {
    id: name, act: name, date: day, version: 1, artistFirst: true, expectedMembers: 1,
    performance: start && end ? { start, end, soundcheck: "No", sets: 1, minutesPerSet: 15, requests: "" } : undefined,
    members: [{ id: "musician", name: "Test musician", status: "Artist signature needed" }],
    workflow: ready, ...extra,
  } as CalendarBooking;
}

test("Calendar keeps cancelled acts visible without letting them change the performance window", () => {
  const [event] = calendarDays([
    act("Last", "23:00", "01:25"),
    act("First", "20:00", "22:30"),
    act("Still no time"),
    act("Cancelled", "15:00", "18:00", { cancelled: true }),
    act("Archived", "10:00", "11:00", { retentionArchived: true }),
  ], day);
  assert.deepEqual(event.acts.map(({ act }) => act), ["Cancelled","First","Last","Still no time"]);
  assert.deepEqual([event.activeCount, event.cancelledCount, event.start, event.end, event.overnight, event.partlyScheduled],
    [3, 1, "20:00", "01:25", true, true]);
});

test("Calendar puts today and future dates before past dates, retaining incomplete dates", () => {
  const dates = ["2026-12-15", "2026-12-06", "", day, "2026-12-05", "2026-02-30"];
  const view = calendarDays(dates.map((date, index) => act(String(index), undefined, undefined, { date })), day);
  assert.deepEqual(view.map(({ date }) => date), [day, "2026-12-15", "2026-12-06", "2026-12-05", ""]);
  assert.equal(view.at(-1)?.acts.length, 2);
});

test("Calendar permits reports for incomplete lineups but observes attendance and payment locks", () => {
  const booking = act("Ready", "21:00", "22:00");
  assert.deepEqual(calendarAttendance(booking, day), { reason: "", canConfirmAsAgreed: true });
  assert.match(calendarAttendance({ ...booking, date: "2026-12-09" }, day).reason, /performance date/);
  assert.match(calendarAttendance({ ...booking, date: "2026-02-30" }, day).reason, /review/);
  assert.match(calendarAttendance({ ...booking, cancelled: true }, day).reason, /cancelled/);
  assert.match(calendarAttendance({ ...booking, approvedVersion: 1 }, day).reason, /venue signs/);
  assert.match(calendarAttendance({ ...booking, members: booking.members.map(m => ({ ...m, paymentId: "synthetic" })) }, day).reason, /payment/);
  const incomplete = { ...booking, members: [], workflow: { label: "Waiting for registrations", action: "none" } as const };
  assert.deepEqual(calendarAttendance(incomplete, day), { reason: "", canConfirmAsAgreed: false });
});

test("Next set uses Copenhagen wall time through midnight and daylight saving", () => {
  assert.deepEqual(calendarClock(new Date("2026-12-06T23:00:00Z")), { date: day, time: "00:00" });
  assert.deepEqual(calendarClock(new Date("2026-07-14T22:00:00Z")), { date: "2026-07-15", time: "00:00" });
});

test("Next set skips elapsed, cancelled, archived and untimed entries but keeps the scheduled minute", () => {
  const future = "2026-12-08";
  const days = calendarDays([
    act("Overnight", "23:00", "01:25", { date: "2026-12-06" }),
    act("Cancelled", "20:40", "21:45", { cancelled: true }),
    act("Archived", "20:42", "21:45", { retentionArchived: true }),
    act("Unscheduled"),
    act("Bad time", "21:60", "22:15"),
    act("Earlier", "19:00", "22:00"),
    act("Next", "20:45", "21:30"),
    act("Tomorrow", "19:00", "22:00", { date: future }),
  ], day);
  assert.deepEqual(calendarNextSet(days, day, "20:45"), { id: "Next", act: "Next", date: day, start: "20:45" });
  assert.deepEqual(calendarNextSet(days, day, "20:46"), { id: "Tomorrow", act: "Tomorrow", date: future, start: "19:00" });
  assert.equal(calendarNextSet(days, future, "20:00"), null);
});

test("Call sheet highlights a running or upcoming set without treating a cancelled set as live", () => {
  const [window] = calendarDays([
    act("First", "19:00", "20:30"),
    act("Cancelled", "20:45", "21:45", { cancelled: true }),
    act("Second", "21:00", "00:30"),
    act("Untimed"),
  ], day);
  assert.deepEqual(calendarSpotlight(window.acts, "18:10"), { id: "First", label: "Starts in 50 min" });
  assert.deepEqual(calendarSpotlight(window.acts, "20:15"), { id: "First", label: "Scheduled now" });
  assert.deepEqual(calendarSpotlight(window.acts, "20:30"), { id: "Second", label: "Starts in 30 min" });
  assert.deepEqual(calendarSpotlight(window.acts, "23:59"), { id: "Second", label: "Scheduled now" });
  assert.deepEqual(calendarSpotlight([window.acts[3]], "21:59"), { id: "Untimed", label: "Today’s running order" });
});


test("Manage by date can include archived bookings without restoring them to Calendar", () => {
  const archived = act("Archived", "20:42", "21:45", { retentionArchived: true });
  assert.equal(calendarDays([archived], day).length, 0);
  assert.equal(calendarDays([archived], day, { includeArchived: true })[0].acts[0].act, "Archived");
});

test("a paid musician stays locked while an unpaid colleague can have attendance corrected", () => {
  const booking = act("Partially paid", "21:00", "22:00", { companyFirst: true, confirmedAt: day });
  const [unpaid] = booking.members;
  const paid = { ...unpaid, id: "paid", paymentId: "previous-payment" };
  booking.members = [paid, unpaid];
  assert.equal(calendarAttendance(booking, day).reason, "");
  assert.equal(calendarMemberAttendanceLocked(booking, paid), true);
  assert.equal(calendarMemberAttendanceLocked(booking, unpaid), false);
});
