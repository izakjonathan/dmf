import assert from "node:assert/strict";
import test from "node:test";
import { navCounts } from "../lib/control-nav.ts";
import type { WorkspaceView } from "../lib/workspace-view.ts";

const make = (id: string, action: string, extras: object = {}) => ({
  id, act: id, date: "2026-12-13", dueOn: "2026-12-13", expectedMembers: 1, members: [],
  performance: { start: "20:00" }, workflow: { action, label: action }, ...extras,
});
const bookings = (items: object[]) => items as unknown as WorkspaceView["bookings"];

test("sidebar counts group venue actions by area and flag overdue payments", () => {
  const counts = navCounts(bookings([
    make("sign-a", "sign"), make("sign-b", "sign"),
    make("pay-late", "pay", { dueOn: "2026-12-01", date: "2026-11-20", members: [{ status: "Ready to pay" }, { status: "Ready to pay" }, { status: "Paid" }] }),
    make("details", "details", { date: "2026-12-20" }),
  ]), "2026-12-13", { date: "2026-12-13", time: "22:00" });
  assert.deepEqual(counts.Contracts, { count: 2, tone: "normal" });
  assert.deepEqual(counts.Payments, { count: 2, tone: "late" }, "one for each musician to pay, as in the title of Payments");
  assert.equal(counts.Bookings?.count, 4);
  assert.equal(counts.Calendar?.count, 2);
});

test("zero counts are omitted and archived or cancelled bookings never count", () => {
  assert.deepEqual(navCounts(bookings([make("x", "sign", { cancelled: true }), make("y", "sign", { retentionArchived: true })]), "2026-12-13"), {});
});

test("tonight's count is only for acts that have started, and goes down as each is recorded", () => {
  const night = (confirmedAt?: string, time = "22:00") => navCounts(bookings([make("first", "pay", { confirmedAt: "2026-12-13T20:00:00Z" }), make("second", "pay", { confirmedAt })]), "2026-12-13", { date: "2026-12-13", time }).Calendar;
  assert.equal(night()?.count, 1);
  assert.equal(night(undefined, "19:59"), undefined);
  assert.equal(night("2026-12-13T21:00:00Z"), undefined);
});
