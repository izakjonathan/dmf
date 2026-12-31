import { strict as assert } from "node:assert";
import test from "node:test";
import { isoWeek } from "../lib/basics.ts";

test("reports handle ISO week boundaries independent of time zone", () => {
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
  }
});
