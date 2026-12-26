import assert from "node:assert/strict";
import test from "node:test";
import { monthCells } from "../lib/month.ts";

test("a month fills whole weeks from Monday", () => {
  const february = monthCells("2027-02");
  assert.deepEqual([february.length, february[0].iso, february.at(-1)!.iso], [28, "2027-02-01", "2027-02-28"]);
  const may = monthCells("2027-05");
  assert.deepEqual([may.length, may[0].iso, may.at(-1)!.iso], [42, "2027-04-26", "2027-06-06"]);
  assert.equal(may.filter((cell) => cell.inMonth).length, 31);
  assert.equal(monthCells("2028-02").filter((cell) => cell.inMonth).length, 29);
});
