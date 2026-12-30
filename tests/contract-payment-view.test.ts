import { strict as assert } from "node:assert";
import test from "node:test";
import {
  contractProgress,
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
  assert.equal(contractProgress({ ...booking, performance: undefined }).subtitle, "Waiting for the band");
  assert.equal(
    readyToReviewContract({
      ...booking,
      members: [member, { ...registered, attendance: "absent" }],
    }),
    false,
  );
  assert.equal(readyToReviewContract(show), false);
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
