import { strict as assert } from "node:assert";
import test from "node:test";
import { attendanceReview, bookingQueueItems, canResolveMember } from "../lib/booking-workbench.ts";

const member = { id: "musician-a", attendance: "played" as const };
const report = {
  id: "act-a", act: "Example Quartet", date: "2026-12-01", dueOn: "2026-12-02",
  confirmedAt: "2026-12-01T22:00:00Z", confirmedBy: "Venue employee", attendanceNote: "Replacement joined the second set.",
  workflow: { label: "Waiting for registrations", action: "none" },
  expectedMembers: 4, artistFirst: true, companyFirst: true, members: [member],
};

test("an incomplete lineup with a recorded attendance report reaches Needs attention, not Waiting", () => {
  const [item] = bookingQueueItems([report]);
  assert.equal(item.group, "blockers");
  assert.equal(item.attendance?.lineup, "1 of 4 musicians registered");
  assert.equal(item.attendance?.note, report.attendanceNote);
  assert.deepEqual(item.booking.workflow, { label: "Waiting for registrations", action: "none" });
  assert.equal(item.attendance?.firstExceptionId, undefined);
});

test("a zero-roster attendance report remains reviewable with no invented member resolution", () => {
  const [item] = bookingQueueItems([{ ...report, members: [], expectedMembers: 0 }]);
  assert.equal(item.group, "blockers");
  assert.equal(item.attendance?.title, "No musicians registered");
  assert.equal(item.attendance?.firstExceptionId, undefined);
});

test("an open musician exception surfaces first without removing an independent payment action", () => {
  const absent = { id: "musician-b", attendance: "absent" as const };
  const [item] = bookingQueueItems([{
    ...report, members: [member, absent], expectedMembers: 2,
    workflow: { label: "Ready to pay", action: "pay" },
  }]);
  assert.equal(item.group, "blockers");
  assert.equal(item.attendance?.firstExceptionId, absent.id);
  assert.equal(item.href, "/?bookingPayments=act-a");
  assert.equal(item.cta, "Record payment");
});

test("notes and resolved exceptions remain readable without keeping a full lineup in Needs attention", () => {
  const resolved = { id: "musician-b", attendance: "issue" as const,
    exceptionResolution: { reason: "Agreed outside this booking", by: "Venue", at: "2026-12-02" } };
  const full = { ...report, members: [member, resolved], expectedMembers: 2 };
  const [item] = bookingQueueItems([full]);
  assert.equal(item.group, "waiting");
  assert.equal(item.attendance?.note, report.attendanceNote);
  assert.equal(item.attendance?.resolved, true);
  assert.equal(item.attendance?.needsAttention, false);
  assert.equal(canResolveMember(full, resolved), false);
  assert.deepEqual(bookingQueueItems([{ ...full, workflow: { label: "Complete", action: "none" } }]), []);
});

test("unrecorded, cancelled, archived and locked records never gain a resolution action", () => {
  const absent = { id: "musician-b", attendance: "absent" as const };
  assert.equal(canResolveMember({ ...report, confirmedAt: undefined }, absent), false);
  assert.equal(canResolveMember({ ...report, cancelled: true }, absent), false);
  assert.equal(canResolveMember({ ...report, retentionArchived: true }, absent), false);
  assert.equal(canResolveMember({ ...report, sourceError: "Sheet unavailable" }, absent), false);
  assert.equal(canResolveMember(report, { ...absent, paymentId: "recorded" }), false);
  assert.equal(attendanceReview({ ...report, confirmedAt: undefined }), null);
});
