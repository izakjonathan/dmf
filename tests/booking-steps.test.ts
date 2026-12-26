import assert from "node:assert/strict";
import test from "node:test";
import { bookingSteps } from "../lib/booking-steps.ts";
import { contractGap, venueNextStep } from "../lib/workflow-copy.ts";

type Input = Parameters<typeof bookingSteps>[0];
const member = (extras: object = {}) => ({ signed: true, status: "Performance confirmation needed", amount: 100, ...extras });
const make = (action: string, extras: Partial<Input> = {}): Input => ({
  expectedMembers: 2, fee: 100, performance: {}, members: [member(), member()], workflow: { action, label: action }, ...extras,
});
const states = (action: string, extras: Partial<Input> = {}) => bookingSteps(make(action, extras)).states;
const played = { confirmedAt: "2026-12-13T20:00:00Z" };

test("the current step is always the one the button is about", () => {
  const unsigned = { members: [member({ signed: false }), member({ signed: false })] };
  assert.deepEqual(states("book", { tentative: true, members: [], performance: undefined }), ["current", "todo", "todo", "todo"]);
  assert.deepEqual(states("sign", unsigned), ["done", "current", "todo", "todo"]);
  assert.deepEqual(states("none", unsigned), ["done", "current", "todo", "todo"]);
  assert.deepEqual(states("none"), ["done", "done", "current", "todo"]);
  assert.deepEqual(states("confirm"), ["done", "done", "current", "todo"]);
});

test("a missing signature does not hide that someone can be paid", () => {
  const members = [member({ attendance: "played", status: "Ready to pay" }), member({ attendance: "played", signed: false, status: "Awaiting signature" })];
  assert.deepEqual(states("pay", { ...played, members }), ["done", "missing", "done", "current"]);
  assert.equal(contractGap({ ...make("pay", { ...played, members }) })?.text, "1 signature missing");
});

test("a booking finishes when everyone who is due a fee is paid", () => {
  const members = [member({ attendance: "played", status: "Paid" }),
    member({ attendance: "absent", signed: false, status: "Exception resolved", exceptionResolution: {} })];
  const steps = bookingSteps(make("none", { ...played, members, workflow: { action: "none", label: "Complete" } }));
  assert.deepEqual(steps.states, ["done", "done", "done", "done"]);
  assert.deepEqual([steps.signed, steps.needed, steps.paid, steps.due, steps.total], [1, 1, 1, 1, 100]);
  assert.equal(contractGap(make("none", { ...played, members })), null);
});

test("a cancelled booking has no current step", () => {
  assert.deepEqual(states("none", { cancelled: true }), ["off", "off", "off", "off"]);
});

test("the wait for the show says tonight on the day", () => {
  const booking = { ...make("none"), date: "2026-12-13", slot: { start: "22:00", end: "23:00" }, performance: { start: "22:00", end: "23:00" },
    workflow: { label: "Booked", action: "none", reason: "Attendance can be recorded once the show starts." } };
  assert.equal(venueNextStep(booking, { date: "2026-12-13", time: "18:00" })?.title, "Tonight, starts 22:00");
  assert.equal(venueNextStep(booking, { date: "2026-12-12", time: "18:00" })?.title, "Ready for the show");
});
