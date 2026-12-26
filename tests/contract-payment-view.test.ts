import { strict as assert } from "node:assert";
import test from "node:test";
import {
  contractProgress,
  excludedFromPayment,
  paymentProgress,
  paymentSplit,
  readyToReviewContract,
  signaturesNeeded,
} from "../lib/contract-payment-view.ts";

const member = {
  id: "musician-1",
  amount: 315_000,
  status: "Paid",
  signed: true,
  signatureStatus: "Signed",
  attendance: "played",
};
const second = {
  id: "musician-2",
  amount: 315_000,
  status: "Ready to pay",
  signed: true,
  signatureStatus: "Signed",
  attendance: "played",
};
const show = {
  members: [member, second],
  expectedMembers: 2,
  fee: 315_000,
  performance: {},
  confirmedAt: "today",
  artistFirst: true,
  companyFirst: true,
  approvedVersion: 1,
  version: 1,
  workflow: { action: "pay", label: "Ready to pay" },
};

test("fee split separates recorded, payable, and not yet ready amounts against an agreed lineup", () => {
  assert.deepEqual(paymentSplit(show), {
    agreed: 630_000,
    recorded: 315_000,
    ready: 315_000,
    notReady: 0,
    note: undefined,
  });
  const held = { ...second, status: "Awaiting signature", signed: false };
  assert.deepEqual(paymentSplit({ ...show, members: [member, held] }), {
    agreed: 630_000,
    recorded: 315_000,
    ready: 0,
    notReady: 315_000,
    note: undefined,
  });
});

test("incomplete or changed terms and attendance exceptions never produce a computed amount due", () => {
  const absent = {
    ...second,
    status: "Artist absent",
    signed: false,
    attendance: "absent",
  };
  const excused = { ...absent, status: "Exception resolved" };
  assert.equal(excludedFromPayment(absent), true);
  assert.equal(excludedFromPayment(excused), true);
  assert.equal(excludedFromPayment({ status: "Cancelled" }), true);
  for (const exception of [absent, excused]) {
    const split = paymentSplit({ ...show, members: [member, exception] });
    assert.equal(split.agreed, 630_000);
    assert.equal(split.ready, 0);
    assert.equal(split.notReady, null);
    assert.match(split.note!, /not an amount due/);
  }
  assert.equal(paymentSplit({ ...show, members: [member] }).agreed, null);
  assert.equal(paymentSplit({ ...show, version: 2 }).agreed, null);
  const mismatch = paymentSplit({
    ...show,
    members: [{ ...member, amount: 320_000 }, second],
  });
  assert.equal(mismatch.recorded, 320_000);
  assert.equal(mismatch.notReady, null);
  assert.match(mismatch.note!, /differ/);
});

test("staff sees the outstanding contract blocker and exact availability through company-first stages", () => {
  const registered = {
    ...second,
    signed: false,
    signatureStatus: "Awaiting venue signature",
  };
  const booking = { ...show, members: [member, registered] };
  assert.equal(readyToReviewContract(booking), true);
  assert.match(
    contractProgress({
      ...booking,
      approvedVersion: 0,
      workflow: { action: "sign", label: "Needs your signature" },
    }).subtitle,
    /^Needs your signature$/,
  );
  assert.match(
    contractProgress({ ...booking, confirmedAt: undefined, workflow: { action: "send", label: "Ready to send contracts" } }).subtitle,
    /ready to send/,
  );
  assert.match(contractProgress(booking).subtitle, /musician signatures/);
  assert.equal(contractProgress({ ...booking, tentative: true, performance: undefined }).subtitle, "Not confirmed");
  assert.equal(contractProgress({ ...booking, performance: undefined }).subtitle, "Waiting for the band contact");
  assert.equal(
    readyToReviewContract({
      ...booking,
      members: [member, { ...registered, attendance: "absent" }],
    }),
    false,
  );
  assert.equal(readyToReviewContract(show), false);
});

test("payment cards show readiness only from backend statuses and group mixed blockers honestly", () => {
  assert.equal(
    paymentProgress(show, [second], "Ready to pay").subtitle,
    "Ready to pay outside Stagebook",
  );
  assert.equal(
    paymentProgress(show, [member], "Paid").subtitle,
    "Recorded as paid",
  );
  const blocked = { ...second, status: "Awaiting signature" };
  assert.match(
    paymentProgress(show, [second, blocked], "Pending").subtitle,
    /Awaiting signature/,
  );
  assert.equal(
    paymentProgress(
      { ...show, sourceError: "Header changed" },
      [second],
      "Pending",
    ).attention,
    true,
  );
  assert.match(
    paymentProgress(
      show,
      [{ ...second, status: "Manual payment needs reconciliation" }],
      "Needs attention",
    ).subtitle,
    /reconciliation/,
  );
});

test("musicians who have not registered count as missing signatures until the show is recorded", () => {
  const waiting = { ...show, confirmedAt: undefined, expectedMembers: 4 };
  assert.equal(signaturesNeeded(waiting), 4);
  assert.equal(signaturesNeeded({ ...waiting, members: [] }), 4);
  assert.equal(signaturesNeeded({ ...waiting, expectedMembers: 0 }), 2);
  assert.equal(signaturesNeeded({ ...waiting, confirmedAt: "today" }), 2);
  // Before the band sends its details, the expected number is only a placeholder.
  assert.equal(signaturesNeeded({ ...waiting, members: [], performance: undefined }), 0);
});
