import test from "node:test";
import assert from "node:assert/strict";
import { buildHonorariumReport, honorariumReviewCsv, type HonorariumPayment } from "../lib/tax-report.ts";

function payment(id: string, extra: Partial<HonorariumPayment> = {}): HonorariumPayment {
  return { id, musicianId: "test-musician", name: "Test performer", band: "Night set", venue: "Venue A",
    paidOn: "2026-01-03", performedOn: "2025-12-30", amount: 315025, kind: "Payment",
    bookingId: "test-booking", ...extra };
}

test("honoraria are grouped by actual paid month, not performance or minimum tariff", () => {
  const report = buildHonorariumReport([
    payment("one"), payment("two", { performedOn: "2026-04-04", paidOn: "2026-05-01", amount: 300000 }),
    payment("refund", { kind: "Refund", paidOn: "2026-05-04", amount: 7500 }),
    payment("outside", { paidOn: "2027-01-01" }),
  ], { year: "2026" });
  assert.equal(report.paid, 615025);
  assert.equal(report.refunds, 7500);
  assert.deepEqual(report.months.map(m => [m.month, m.paid, m.refunds]), [
    ["2026-01", 315025, 0], ["2026-05", 300000, 7500],
  ]);
  assert.equal(report.rows[0].benchmark, null);
  assert.equal(report.rows[1].benchmark, 315000);
  assert.equal(report.rows[1].amount, 300000);
  assert.equal(report.rows[2].benchmark, null);
});

test("voided, explicitly tagged tests and duplicate or invalid entries are excluded", () => {
  const report = buildHonorariumReport([
    payment("one"), payment("dup"), payment("dup"), payment("bad", { paidOn: "2026-01-32" }),
    payment("test", { band: "[Test] Ignore" }), payment("void", { voidReason: "Corrected" }),
    payment("venue", { venue: "Venue B" }), payment("next", { paidOn: "2026-02-01" }),
  ], { year: "2026", month: "01", venue: "Venue A" });
  assert.deepEqual(report.rows.map(r => r.id), ["one"]);
  assert.deepEqual([report.voided, report.tests, report.needsReview], [1, 1, 3]);
});

test("the semicolon review file keeps cents, separates refunds and withholds private fields", () => {
  const source = { ...payment("csv", { name: '=2+2', band: 'Jazz;"night"' }), notes: "PRIVATE-NOTE",
    email: "private@example.test", cpr: "PRIVATE-CPR", account: "PRIVATE-ACCOUNT" };
  const csv = honorariumReviewCsv(buildHonorariumReport([source, payment("refund", { kind: "Refund", amount: 125 })], { year: "2026" }));
  assert.match(csv, /"'=2\+2";/);
  assert.ok(csv.includes('"Jazz;""night"""'));
  assert.ok(csv.includes('"3150,25"'));
  assert.ok(csv.includes('"-1,25"'));
  assert.doesNotMatch(csv, /PRIVATE|private@example.test/);
  assert.ok(csv.includes("Stagebook DMF reference DKK (not reportable amount)"));
});
