import { strict as assert } from "node:assert";
import test from "node:test";
import { deriveBookingStage } from "../lib/booking-stage.ts";

const eligible = {
  cancelled: false, invited: true, scheduled: true, registered: 2, expected: 2,
  fee: 10000, issued: true, signed: 0, signatureTarget: 2, legacyApproval: false,
  venueSigned: false, confirmed: false, canConfirm: true, paymentStates: ["Artist signature needed"],
};

test("a full lineup can confirm attendance before musician signatures or delivery recovery", () => {
  const stage = deriveBookingStage({ ...eligible, signed: 1, mailIssue: "MAIL_PERMISSION" });
  assert.equal(stage.action, "confirm");
  assert.equal(stage.reason, "Musician signatures pending (1/2)");
  assert.equal("attendanceMailIssue" in stage && stage.attendanceMailIssue, "MAIL_PERMISSION");
  const notIssued = deriveBookingStage({ ...eligible, issued: false });
  assert.equal(notIssued.action, "confirm");
  assert.equal(notIssued.reason, "Signing requests not yet issued");
});

test("future, cancelled, incomplete and source-blocked bookings retain the original safeguards", () => {
  for (const [overrides, action] of [
    [{ canConfirm: false }, "none"],
    [{ cancelled: true }, "none"],
    [{ sourceError: "Invalid booking row" }, "details"],
    [{ registered: 1 }, "none"],
    [{ scheduled: false }, "none"],
    [{ fee: 0 }, "details"],
    [{ legacyApproval: true }, "sign"],
  ] as const) {
    assert.equal(deriveBookingStage({ ...eligible, ...overrides }).action, action);
  }
});

test("after attendance, signatures and countersignature still gate payment", () => {
  const attended = { ...eligible, confirmed: true };
  assert.equal(deriveBookingStage(attended).label, "Waiting for signatures");
  assert.equal(deriveBookingStage({ ...attended, issued: false }).action, "issue");
  assert.equal(deriveBookingStage({ ...attended, signed: 2 }).action, "sign");
  assert.equal(deriveBookingStage({ ...attended, signed: 2, venueSigned: true, paymentStates: ["Ready to pay"] }).action, "pay");
});
