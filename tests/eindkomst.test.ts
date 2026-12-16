import test from "node:test";
import assert from "node:assert/strict";
import { makeEindkomstFile, eindkomstFields, type EindkomstPayment } from "../lib/eindkomst.ts";

function payment(id: string, extra: Partial<EindkomstPayment> = {}): EindkomstPayment {
  return { id, musicianId: "person-1", recipientCpr: "010190-1234",
    periodStart: "2025-12-30", periodEnd: "2025-12-30", paidOn: "2026-01-03",
    amount: 315025, approved: true, ...extra };
}
const account = { payer: "12345678", reporter: "23456789", mode: "T" as const, today: "2026-12-15" };

test("eIndkomst CSV follows Skattestyrelsen's sparse header, payer and date groups", async () => {
  const file = await makeEindkomstFile({ ...account, entries: [
    payment("one"), payment("two", { musicianId: "person-2", recipientCpr: "0202904567" }),
    payment("three", { periodStart: "2026-03-05", periodEnd: "2026-03-06", paidOn: "2026-03-12" }),
  ] });
  const [header, jan, janContinuation, march] = file.csv.trimEnd().split("\r\n").map(line => line.split(";"));
  assert.deepEqual(header, eindkomstFields);
  assert.deepEqual(jan.slice(0, 4), ["23456789", file.batch, "T", "12345678"]);
  assert.match(jan[4], /^SG[0-9A-F]{14}$/);
  assert.deepEqual(jan.slice(5), ["20251230", "20251230", "20260103", "B", "05", "0101901234", "", "3150,25"]);
  assert.deepEqual(janContinuation.slice(0, 10), Array(10).fill(""));
  assert.deepEqual(janContinuation.slice(10), ["0202904567", "", "3150,25"]);
  assert.notEqual(march[4], jan[4]);
  assert.deepEqual(march.slice(5, 10), ["20260305", "20260306", "20260312", "B", "05"]);
  assert.equal(file.rowCount, 3);
  assert.match(file.csv, /^[\x00-\x7f]+$/);
});

test("export IDs are stable across re-downloads and test and production are separate", async () => {
  const entries = [payment("one"), payment("two", { amount: 10000 })];
  const a = await makeEindkomstFile({ ...account, entries });
  const b = await makeEindkomstFile({ ...account, entries: [...entries].reverse() });
  const live = await makeEindkomstFile({ ...account, mode: "P", entries });
  assert.equal(a.csv, b.csv);
  assert.notEqual(a.batch, live.batch);
  assert.match(live.csv, /;P;12345678;/);
  assert.match(a.csv, /;3250,25\r\n$/);
  assert.equal(a.rowCount, 1);
});

test("export refuses unreviewed payments, duplicate entries and bad dates or identifiers", async () => {
  const ex = (entries: EindkomstPayment[]) => makeEindkomstFile({ ...account, entries });
  await assert.rejects(ex([payment("one", { approved: false })]), /Review/);
  await assert.rejects(ex([payment("one"), payment("one")]), /distinct/);
  await assert.rejects(ex([payment("one", { recipientCpr: "12345678" })]), /CPR/);
  await assert.rejects(ex([payment("one"), payment("two", { musicianId: "other-record" })]), /share a CPR/);
  await assert.rejects(ex([payment("one", { periodStart: "2025-02-29" })]), /dates/);
  await assert.rejects(ex([payment("one", { paidOn: "2026-12-16" })]), /dates/);
  await assert.rejects(ex([payment("one", { amount: -1 })]), /positive/);
  await assert.rejects(makeEindkomstFile({ ...account, payer: "=2+2", entries: [payment("one")] }), /registered/);
});

test("a sole trader is reported on the CVR column, never on both CPR and CVR", async () => {
  const trader = payment("trader", { musicianId: "trader-1", recipientCpr: undefined, recipientCvr: "87654321" });
  const file = await makeEindkomstFile({ ...account, entries: [payment("one"), trader] });
  const [, person, business] = file.csv.trimEnd().split("\r\n").map(line => line.split(";"));
  assert.deepEqual(person.slice(10), ["0101901234", "", "3150,25"]);
  assert.deepEqual(business.slice(10), ["", "87654321", "3150,25"]);
  const ex = (entries: EindkomstPayment[]) => makeEindkomstFile({ ...account, entries });
  await assert.rejects(ex([payment("one", { recipientCvr: "87654321" })]), /either/);
  await assert.rejects(ex([payment("one", { recipientCpr: undefined })]), /either/);
  await assert.rejects(ex([payment("one", { recipientCpr: undefined, recipientCvr: "1234" })]), /CVR/);
});

test("separate payment selections with identical dates receive unique reporting group IDs", async () => {
  const first = await makeEindkomstFile({ ...account, entries: [payment("one")] });
  const second = await makeEindkomstFile({ ...account, entries: [payment("two")] });
  const group = (file: typeof first) => file.csv.split("\r\n")[1].split(";")[4];
  assert.notEqual(group(first), group(second));
});
