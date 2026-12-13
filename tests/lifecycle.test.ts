import assert from "node:assert/strict";
import test from "node:test";
import { lifecycleSteps } from "../lib/lifecycle.ts";

const base = { date: "2026-12-20", workflow: { label: "Waiting" }, members: [{ signed: false, status: "Pending" }] };
const states = (b: Parameters<typeof lifecycleSteps>[0], day = "2026-12-13") => lifecycleSteps(b, day).map((s) => s.state);

test("new booking: contract is current", () => {
  assert.deepEqual(states(base), ["done", "current", "todo", "todo"]);
});
test("signed but show in the future: show is current", () => {
  assert.deepEqual(states({ ...base, members: [{ signed: true, status: "Pending" }] }), ["done", "done", "current", "todo"]);
});
test("show passed, unpaid: payment is current", () => {
  assert.deepEqual(states({ ...base, date: "2026-12-01", members: [{ signed: true, status: "Ready to pay" }] }), ["done", "done", "done", "current"]);
});
test("paid and cancelled", () => {
  assert.deepEqual(states({ ...base, date: "2026-12-01", workflow: { label: "Complete" }, members: [{ signed: true, status: "Paid" }] }), ["done", "done", "done", "done"]);
  assert.deepEqual(states({ ...base, cancelled: true }), ["off", "off", "off", "off"]);
});
