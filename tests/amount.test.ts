import assert from "node:assert/strict";
import test from "node:test";
import { parseKroner } from "../lib/amount.ts";

test("amounts are read the way they are written in Denmark", () => {
  for (const [text, minor] of [
    ["3150", 315000], ["3.150", 315000], ["3150,50", 315050], ["3.150,5", 315050], ["3150.50", 315050], ["1.234.567", 123456700],
    ["3 150", 315000], [" 3.150 kr. ", 315000], ["0", 0], ["80", 8000], ["0,29", 29], ["1.15", 115],
  ] as const) assert.equal(parseKroner(text), minor, text);
});

test("an amount that could mean two things is not guessed", () => {
  for (const text of ["", "abc", "3,150", "3.15.0", "3.1500", "0.150", "-5", "1e3", "3,150.50", "."]) assert.equal(parseKroner(text), null, text);
});
