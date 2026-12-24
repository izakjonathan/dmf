import test from "node:test";
import assert from "node:assert/strict";
import { calendarAttendance, calendarMemberAttendanceLocked, calendarClock, calendarDays, calendarNextSet, calendarSpotlight, nextStartToday, lastNight, nightOrder, performanceStarted, type CalendarBooking } from "../lib/calendar-view.ts";
import { deriveBookingStage } from "../lib/booking-stage.ts";

const day = "2026-12-07";
const now = { date: day, time: "21:00" };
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
  assert.deepEqual(calendarAttendance(booking, now), { reason: "", canConfirmAsAgreed: true });
  assert.match(calendarAttendance({ ...booking, date: "2026-12-09" }, now).reason, /performance date/);
  assert.match(calendarAttendance({ ...booking, date: "2026-02-30" }, now).reason, /review/);
  assert.match(calendarAttendance({ ...booking, cancelled: true }, now).reason, /cancelled/);
  assert.match(calendarAttendance({ ...booking, approvedVersion: 1 }, now).reason, /venue signs/);
  assert.match(calendarAttendance({ ...booking, members: booking.members.map(m => ({ ...m, paymentId: "synthetic" })) }, now).reason, /payment/);
  const incomplete = { ...booking, members: [], workflow: { label: "Waiting for registrations", action: "none" } as const };
  assert.deepEqual(calendarAttendance(incomplete, now), { reason: "", canConfirmAsAgreed: false });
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
  assert.equal(calendarAttendance(booking, now).reason, "");
  assert.equal(calendarMemberAttendanceLocked(paid), true);
  assert.equal(calendarMemberAttendanceLocked(unpaid), false);
});

test("attendance opens at the start time, and a start after midnight belongs to the night before", () => {
  const evening = act("Evening", "21:00", "22:00");
  assert.equal(performanceStarted(evening, { date: day, time: "20:59" }), false);
  assert.match(calendarAttendance(evening, { date: day, time: "20:59" }).reason, /when the show starts, at 21:00/);
  assert.equal(performanceStarted(evening, now), true);
  // Attendance recorded earlier can still be corrected.
  assert.equal(calendarAttendance({ ...evening, confirmedAt: day }, { date: day, time: "10:00" }).reason, "");
  const late = act("Late", "00:30", "01:30");
  assert.equal(performanceStarted(late, { date: day, time: "23:59" }), false);
  assert.equal(performanceStarted(late, { date: "2026-12-08", time: "00:30" }), true);
  assert.equal(performanceStarted(act("No time"), { date: day, time: "00:00" }), true);
  assert.equal(nextStartToday([late, evening], { date: day, time: "12:00" }), "21:00");
  assert.equal(nextStartToday([late, evening], now), "");
  assert.equal(nextStartToday([late], { date: "2026-12-08", time: "00:10" }), "00:30");
  assert.deepEqual([late, act("No time"), evening].sort((a, b) => nightOrder(a).localeCompare(nightOrder(b))).map(({ act }) => act), ["Evening", "Late", "No time"]);
});

test("last night stays in front until 6 while an act is left to confirm, and for whoever has it open", () => {
  const night = (...acts: Partial<CalendarBooking>[]) => [{ date: "2026-12-23", acts: acts as CalendarBooking[] }, { date: "2026-12-24", acts: [act("Today")] }];
  const open = night({ confirmedAt: "2026-12-23T22:00:00Z" }, {}), done = night({ confirmedAt: "2026-12-23T22:00:00Z" });
  const late = { date: "2026-12-24", time: "00:12" };
  assert.equal(lastNight(open, late)?.date, "2026-12-23");
  assert.equal(lastNight(open, { ...late, time: "05:59" })?.date, "2026-12-23");
  assert.equal(lastNight(open, { ...late, time: "06:00" }, "2026-12-23"), undefined);
  // Confirming the last act does not take the night away, but a new visit starts with today.
  assert.equal(lastNight(done, late, "2026-12-23")?.date, "2026-12-23");
  assert.equal(lastNight(done, late), undefined);
  assert.equal(lastNight(done, late, "2026-12-22"), undefined);
  assert.equal(lastNight(night({ cancelled: true }, { tentative: true }), late, "2026-12-23"), undefined);
});
