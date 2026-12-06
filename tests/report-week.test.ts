import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { demoWorkspace, isoWeek } from "../lib/model.ts";

const script = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");
const { weekKey, rowsFor } = runInNewContext(script + "\n({ weekKey, rowsFor });");

test("reports and Sheets handle ISO week boundaries independent of time zone", () => {
  for (const [paidOn, expected] of [
    ["2026-12-27", "2026-W52"],
    ["2026-12-28", "2026-W53"],
    ["2027-01-01", "2026-W53"],
    ["2027-01-03", "2026-W53"],
    ["2027-01-04", "2027-W01"],
    ["2027-01-10", "2027-W01"],
    ["2027-01-11", "2027-W02"],
    ["2027-02-05", "2027-W05"],
    ["2027-12-31", "2027-W52"],
    ["2028-01-02", "2027-W52"],
    ["2028-01-03", "2028-W01"],
    ["2028-02-29", "2028-W09"],
    ["2029-12-31", "2030-W01"],
  ]) {
    assert.equal(isoWeek(paidOn), expected, `Reports: ${paidOn}`);
    assert.equal(weekKey(paidOn), expected, `Sheets: ${paidOn}`);
  }
});

test("Sheet Summary groups payments on the paid date, net of refunds and voids", () => {
  const state = demoWorkspace();
  const base = { ...state.payments[0], performedOn: "2026-12-20" };
  state.payments = [
    { ...base, paidOn: "2026-12-31", amount: 12500 },
    { ...base, paidOn: "2027-01-03", amount: 15000 },
    { ...base, paidOn: "2027-01-04", amount: 20000 },
    { ...base, paidOn: "2027-01-08", amount: 5000, kind: "Refund" },
    { ...base, paidOn: "2027-01-10", amount: 5000, voidReason: "Fixture" },
  ].map((p) => ({ ...p, id: crypto.randomUUID() })) as typeof state.payments;

  const { Payments, Summary } = rowsFor(state);
  const groups = (type: string) => Array.from(
    Summary.filter((row: unknown[]) => row[0] === type),
    (row: unknown[]) => [row[1], row[2]],
  );

  assert.deepEqual(groups("Week"), [["2026-W53", 275], ["2027-W01", 150]]);
  assert.deepEqual(groups("Month"), [["2026-12", 125], ["2027-01", 300]]);
  assert.deepEqual(groups("Year"), [["2026", 125], ["2027", 300]]);
  assert.deepEqual(
    Array.from(Payments.slice(1), (row: unknown[]) => [row[5], row[6], row[7], row[8]]),
    [
      ["2026-12-31", "2026-12-20", 125, 125],
      ["2027-01-03", "2026-12-20", 150, 150],
      ["2027-01-04", "2026-12-20", 200, 200],
      ["2027-01-08", "2026-12-20", 50, -50],
      ["2027-01-10", "2026-12-20", 50, 0],
    ],
  );
});
