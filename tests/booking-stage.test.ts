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

test("a booking is complete once signed and confirmed, with payment tracked separately", () => {
  const done = { ...eligible, venueSigned: true, confirmed: true, signed: 2, companyFirst: true };
  const unpaid = deriveBookingStage({ ...done, paymentStates: ["Ready to pay", "Ready to pay"] });
  assert.equal(unpaid.label, "Complete");
  assert.equal(unpaid.action, "pay");
  assert.equal("payment" in unpaid && unpaid.payment, "Awaiting payment");
  const partly = deriveBookingStage({ ...done, paymentStates: ["Paid", "Ready to pay"] });
  assert.equal(partly.label, "Complete");
  assert.equal(partly.action, "pay");
  const paid = deriveBookingStage({ ...done, paymentStates: ["Paid", "Paid"] });
  assert.equal(paid.label, "Complete");
  assert.equal(paid.action, "none");
  assert.equal("payment" in paid && paid.payment, "Paid");
});

test("a booking with a missing signature or an exception is not complete", () => {
  const done = { ...eligible, venueSigned: true, confirmed: true, signed: 2, companyFirst: true };
  assert.notEqual(deriveBookingStage({ ...done, signed: 1, paymentStates: ["Paid", "Artist signature needed"] }).label, "Complete");
  assert.notEqual(deriveBookingStage({ ...done, paymentStates: ["Ready to pay", "Performance exception"] }).label, "Complete");
});
