import { strict as assert } from "node:assert";
import test from "node:test";
import { demoWorkspace } from "../lib/model.ts";
import { anonymizeWorkspace, workspaceRetentionPlan } from "../lib/workspace-retention.ts";

test("database retention removes private references and preserves financial dates and amounts", () => {
  const workspace = demoWorkspace();
  const person = workspace.musicians[0];
  person.createdAt = "2018-01-01";
  person.sensitiveRef = "test-reference";
  workspace.payments = [{
    id: "fixture-payment", musicianId: person.id, name: person.name, band: person.name, venue: "Fixture",
    paidOn: "2019-01-14", performedOn: "2019-01-12", recordedAt: "2019-01-14", reference: "Fixture reference",
    amount: 315025, notes: "Fixture personal note", kind: "Payment",
  }];
  workspace.bookingVerifications = [{ id: "test", bookingId: "test", email: person.email, hash: "test", expiresAt: "2019-01-01" }];
  const plan = workspaceRetentionPlan(workspace, 2021);
  assert.ok(plan.ids.has(person.id));
  assert.equal(plan.counts.payments, 1);
  assert.equal(person.sensitiveRef, "test-reference");
  anonymizeWorkspace(workspace, plan, "2026-12-11T00:00:00Z");
  assert.equal(person.email, "");
  assert.equal(person.sensitiveRef, undefined);
  assert.equal(workspace.bookingVerifications.length, 0);
  assert.equal(workspace.payments[0].name, "Anonymised musician");
  assert.equal(workspace.payments[0].reference, "");
  assert.equal(workspace.payments[0].amount, 315025);
  assert.equal(workspace.payments[0].paidOn, "2019-01-14");
  assert.ok(!workspaceRetentionPlan(workspace, 2021).ids.has(person.id));
});

test("database retention defers an old member when a related booking still has open obligations", () => {
  const workspace = demoWorkspace();
  const [old, recent] = workspace.musicians;
  workspace.payments = [];
  old.createdAt = "2018-01-01";
  recent.createdAt = "2024-01-01";
  workspace.bookings = [{
    id: "old-booking", act: "Fixture", date: "2019-01-12", dueOn: "2019-01-14", version: 1, contactEmail: old.email,
    expectedMembers: 2, fee: 10000, paymentType: "Cash", members: [
      { id: "old", musicianId: old.id, name: old.name, email: old.email, paymentId: "previous-payment" },
      { id: "recent", musicianId: recent.id, name: recent.name, email: recent.email },
    ],
  }, {
    id: "recent-booking", act: "Later fixture", date: "2024-01-12", dueOn: "2024-01-14", version: 1,
    contactEmail: recent.email, expectedMembers: 1, fee: 10000, paymentType: "Cash",
    members: [{ id: "later", musicianId: recent.id, name: recent.name, email: recent.email }],
  }];
  const plan = workspaceRetentionPlan(workspace, 2021);
  assert.ok(!plan.ids.has(old.id));
  assert.ok(plan.counts.deferred >= 1);
});
