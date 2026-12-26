import assert from "node:assert/strict";
import test from "node:test";
import { rankCommands, type CommandItem } from "../lib/command-search.ts";

const items: CommandItem[] = [
  { id: "new", group: "Actions", label: "New booking" },
  { id: "page-bookings", group: "Pages", label: "Bookings" },
  { id: "page-payments", group: "Pages", label: "Payments" },
  { id: "b1", group: "Bookings", label: "Sofie Lund Trio", hint: "13 Dec · Needs your signature" },
  { id: "b2", group: "Bookings", label: "After Hours Quartet", hint: "14 Dec · Paid" },
  { id: "m1", group: "Musicians", label: "Émil Berg", hint: "Double bass" },
];

test("an empty query lists only actions and pages", () => {
  assert.deepEqual(rankCommands(items, "").map((i) => i.id), ["new", "page-bookings", "page-payments"]);
});

test("every word must match and label matches rank first", () => {
  assert.deepEqual(rankCommands(items, "sofie trio").map((i) => i.id), ["b1"]);
  assert.deepEqual(rankCommands(items, "book").map((i) => i.id), ["new", "page-bookings"]);
  assert.deepEqual(rankCommands(items, "sign").map((i) => i.id), ["b1"]);
  assert.deepEqual(rankCommands(items, "zzz"), []);
});

test("matching ignores case and accents and keeps group order", () => {
  assert.deepEqual(rankCommands(items, "emil").map((i) => i.id), ["m1"]);
  assert.deepEqual(rankCommands(items, "B").map((i) => i.group), ["Actions", "Pages", "Musicians"]);
});

test("each group is capped", () => {
  const many = Array.from({ length: 20 }, (_, n): CommandItem => ({ id: "x" + n, group: "Bookings", label: "Show " + n }));
  assert.equal(rankCommands(many, "show", 5).length, 5);
});
