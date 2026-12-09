import assert from "node:assert/strict";
import { test } from "node:test";
import { copenhagenDateTime, isIsoDate } from "../lib/civil-date.ts";

test("ISO calendar dates reject rollover, timestamps and non-padded components", () => {
  for (const value of ["2026-02-29", "2024-02-30", "2026-12-00", "2026-13-01", "2026-1-02", "2026-01-02T00:00:00Z"]) {
    assert.equal(isIsoDate(value), false, value);
  }
  assert.equal(isIsoDate("2024-02-29"), true);
  assert.equal(isIsoDate("1899-12-31"), true); // eIndkomst applies its own year floor.
});

test("Copenhagen clock uses the correct local day in winter and summer", () => {
  assert.deepEqual(copenhagenDateTime(new Date("2026-12-08T23:00:00Z")), { date: "2026-12-09", time: "00:00" });
  assert.deepEqual(copenhagenDateTime(new Date("2026-06-08T22:15:00Z")), { date: "2026-06-09", time: "00:15" });
  assert.deepEqual(copenhagenDateTime(new Date("2026-10-25T01:15:00Z")), { date: "2026-10-25", time: "02:15" });
});
