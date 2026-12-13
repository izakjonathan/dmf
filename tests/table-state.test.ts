import assert from "node:assert/strict";
import test from "node:test";
import { readTableState, sortRows, writeTableState } from "../lib/table-state.ts";

test("sortRows sorts numbers and text, stable on ties", () => {
  const rows = [{ n: "b", v: 2 }, { n: "a", v: 2 }, { n: "c", v: 1 }];
  const acc = { v: (r: typeof rows[0]) => r.v, n: (r: typeof rows[0]) => r.n };
  assert.deepEqual(sortRows(rows, "v", "asc", acc).map((r) => r.n), ["c", "b", "a"]);
  assert.deepEqual(sortRows(rows, "v", "desc", acc).map((r) => r.n), ["b", "a", "c"]);
  assert.deepEqual(sortRows(rows, "n", "asc", acc).map((r) => r.n), ["a", "b", "c"]);
  assert.deepEqual(sortRows(rows, "zzz", "asc", acc), rows);
});

test("table state round-trips and keeps other params", () => {
  const allowed = { filters: ["Paid", "Overdue"], sorts: ["due", "amount"] };
  const search = writeTableState("?view=payments", "p", { filter: "Overdue", sort: "amount", dir: "desc", selected: "b1" });
  assert.equal(new URLSearchParams(search).get("view"), "payments");
  assert.deepEqual(readTableState(search, "p", allowed), { filter: "Overdue", sort: "amount", dir: "desc", selected: "b1" });
  assert.equal(writeTableState(search, "p", {}), "?view=payments");
});

test("table state ignores unknown values", () => {
  const allowed = { filters: ["Paid"], sorts: ["due"] };
  assert.deepEqual(readTableState("?pf=evil&ps=x&pd=up", "p", allowed), { filter: "", sort: "", dir: "", selected: "" });
});
