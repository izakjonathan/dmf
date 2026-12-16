import assert from "node:assert/strict";
import test from "node:test";
import { demoWorkspace, clientWorkspace, type Payment } from "../lib/model.ts";
import {
  filingSelection, makeReviewedFiling, paymentReportingView, reservedFiling, saveFilingReceipt,
  saveTaxReview, taxReviewInput, type FilingBatch,
} from "../lib/payment-reporting.ts";
import { workspaceRetentionPlan } from "../lib/workspace-retention.ts";
import { eindkomstFields } from "../lib/eindkomst.ts";

const today = "2026-07-26";
const now = today + "T12:00:00Z";
const payer = "12345678";
const income = taxReviewInput.parse({
  treatment: "b-income", payer, confirmed: true, periodStart: "2026-06-29", periodEnd: "2026-06-30",
});
const directReceipts = { reference: "TASTSELV-DEMO-1", date: today };

function fixture() {
  const state = demoWorkspace();
  const musician = state.musicians[0];
  const base: Payment = {
    id: crypto.randomUUID(), musicianId: musician.id, name: "Fictional Performer", band: "Demo Trio", venue: "Example Venue",
    reference: "", paidOn: "2026-07-01", performedOn: "2026-06-30", amount: 125055, kind: "Payment",
    notes: "", recordedAt: "2026-07-01T10:00:00Z",
  };
  state.payments = [base, { ...base, id: crypto.randomUUID(), paidOn: "2026-06-30" }];
  return state;
}

function productionBatch(paymentId: string): FilingBatch {
  return {
    id: crypto.randomUUID(), batch: "SBTESTONLY", checksum: "fixture-checksum", month: "2026-07", venue: "Example Venue",
    paymentIds: [paymentId], payer, reporter: "", createdAt: now,
  };
}

test("tax review is explicit and limited to eligible recorded payments", () => {
  const state = fixture();
  const [payment, earlier] = state.payments;
  assert.throws(() => filingSelection(state, [payment.id], today), /reviewed/);
  assert.throws(() => taxReviewInput.parse({ ...income, confirmed: false }));
  for (const update of [{ voidReason: "Corrected" }, { kind: "Refund" as const }, { band: "[TEST] Trio" }]) {
    const current = state.payments[0];
    state.payments[0] = { ...current, ...update };
    assert.throws(() => saveTaxReview(state, payment.id, income, today, now), /eligible/);
    state.payments[0] = current;
  }
  saveTaxReview(state, earlier.id, {
    treatment: "filed-elsewhere", receiptDate: today, receiptReference: "EXT-1",
  }, today, now);
  assert.throws(() => filingSelection(state, [earlier.id], today), /reviewed/);
  assert.throws(() => saveTaxReview(state, earlier.id, income, today, now), /filed outside/);
  saveTaxReview(state, payment.id, income, today, now);
  assert.equal(filingSelection(state, [payment.id], today).payer, payer);
  assert.equal(Object.hasOwn(clientWorkspace(state), "paymentReporting"), false);
  assert.equal(Object.hasOwn(state.paymentReporting!.reviews[payment.id], "confirmed"), false);
});

test("official file selection preserves the paid date, approved work period and exact amount", async () => {
  const state = fixture();
  const [payment, earlier] = state.payments;
  saveTaxReview(state, payment.id, income, today, now);
  saveTaxReview(state, earlier.id, income, today, now);
  assert.throws(() => filingSelection(state, [payment.id, earlier.id], today), /one reporting SE number/);
  assert.throws(() => filingSelection(state, [payment.id, payment.id], today), /distinct/);
  earlier.paidOn = payment.paidOn;
  saveTaxReview(state, earlier.id, taxReviewInput.parse({ ...income, payer: "23456789" }), today, now);
  assert.throws(() => filingSelection(state, [payment.id, earlier.id], today), /one reporting SE number/);
  const selection = filingSelection(state, [payment.id], today);
  const savedCprs = new Map([[payment.id, "010190-1111"]]);
  const settings = { selection, savedCprs, manualCprs: new Map<string, string>(), reporter: "", today, mode: "P" as const, attempt: "one" };
  await assert.rejects(makeReviewedFiling({ ...settings, savedCprs: new Map() }), /no stored CPR/);
  const file = await makeReviewedFiling(settings);
  const repeat = await makeReviewedFiling(settings);
  const retry = await makeReviewedFiling({ ...settings, attempt: "two" });
  const test = await makeReviewedFiling({ ...settings, mode: "T" });
  assert.equal(file.csv, repeat.csv);
  assert.notEqual(file.batch, retry.batch);
  assert.notEqual(file.batch, test.batch);
  const [header, data] = file.csv.trimEnd().split("\r\n").map(row => row.split(";"));
  assert.deepEqual(header, eindkomstFields);
  assert.deepEqual(data.slice(5), ["20260629", "20260630", "20260701", "B", "05", "0101901111", "", "1250,55"]);
});

test("a sole trader without VAT is filed on the business CVR, and other businesses are refused", async () => {
  const state = fixture();
  const [payment] = state.payments;
  const person = state.musicians.find(entry => entry.id === payment.musicianId)!;
  Object.assign(person, { payee: "Business", businessType: "Sole trader", cvr: "87654321" });
  saveTaxReview(state, payment.id, income, today, now);
  assert.throws(() => filingSelection(state, [payment.id], today), /sole trader without Danish VAT/);
  person.vatRegistered = "Yes";
  assert.throws(() => filingSelection(state, [payment.id], today), /sole trader without Danish VAT/);
  person.vatRegistered = "No";
  const selection = filingSelection(state, [payment.id], today);
  const settings = { selection, savedCprs: new Map<string, string>(), manualCprs: new Map<string, string>(), reporter: "", today, mode: "T" as const, attempt: "" };
  await assert.rejects(makeReviewedFiling({ ...settings, manualCprs: new Map([[payment.id, "010190-1111"]]) }), /CVR/);
  const file = await makeReviewedFiling(settings);
  const [, data] = file.csv.trimEnd().split("\r\n").map(row => row.split(";"));
  assert.deepEqual(data.slice(9), ["05", "", "87654321", "1250,55"]);
});

test("batch locks survive a pending, accepted or partial result and a full rejection releases them", () => {
  for (const result of ["accepted", "rejected", "partial"] as const) {
    const state = fixture();
    const [payment] = state.payments;
    saveTaxReview(state, payment.id, income, today, now);
    const batch = productionBatch(payment.id);
    state.paymentReporting!.batches.push(batch);
    assert.equal(reservedFiling(state, payment.id), batch);
    assert.throws(() => filingSelection(state, [payment.id], today), /available/);
    assert.equal(filingSelection(state, [payment.id], today, batch).entries[0].payment.id, payment.id);
    assert.throws(() => saveTaxReview(state, payment.id, income, today, now), /existing/);
    assert.equal(workspaceRetentionPlan(state, 2030).ids.has(payment.musicianId), false);
    saveFilingReceipt(state, batch, { ...directReceipts, result }, today, now);
    assert.equal(Boolean(reservedFiling(state, payment.id)), result !== "rejected");
    assert.throws(() => saveFilingReceipt(state, batch, { ...directReceipts, result }, today, now), /already resolved/);
    assert.doesNotMatch(JSON.stringify(paymentReportingView(state)), /fixture-checksum/);
    assert.equal(workspaceRetentionPlan(state, 2030).ids.has(payment.musicianId), true);
  }
});
