import assert from "node:assert/strict";
import test from "node:test";
import { controlCenter, paymentTotalsCsv } from "../lib/control-center.ts";
import type { WorkspaceView } from "../lib/workspace-view.ts";

test("owner desk sorts show starts, leads with blockers and excludes archived or cancelled acts", () => {
  const make = (id: string, start: string, action: string, extras: object = {}) => ({
    id, act: id, date: "2026-12-09", dueOn: "2026-12-09", expectedMembers: 1, members: [], performance: { start },
    workflow: { action, label: action }, ...extras,
  });
  const result = controlCenter([
    make("later", "22:00", "confirm"),
    make("blocker", "21:00", "details"),
    make("earliest", "20:00", "none"),
    make("cancelled", "18:00", "details", { cancelled: true }),
    make("archived", "17:00", "details", { retentionArchived: true }),
  ] as unknown as WorkspaceView["bookings"], "2026-12-09");
  assert.equal(result.next?.id, "earliest");
  assert.deepEqual(result.priority.map((x) => x.booking.id), ["blocker", "later"]);
  assert.equal(result.waiting, 1);
  assert.equal(result.today.length, 3);
});

test("period totals CSV contains only period and exact net DKK for selected grouping", () => {
  const csv = paymentTotalsCsv("month", new Map([["2026-10", 123450], ["2026-11", -1250],
    ["=BAD()", 3], ["2026-W04", 5], ["2026-09", 1.7]]));
  assert.equal(csv, '\uFEFFPeriod;Net paid (DKK)\r\n"2026-11";"-12,50"\r\n"2026-10";"1234,50"\r\n');
});
