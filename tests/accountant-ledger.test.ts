import test from "node:test";
import assert from "node:assert/strict";
import { demoWorkspace, issueVouchers, type Payment } from "../lib/model.ts";
import { accountantLedgerRows, accountantLedgerCsv, ledgerHeaders } from "../lib/accountant-ledger.ts";

const payment = (overrides: Partial<Payment>): Payment => ({
  id: crypto.randomUUID(), musicianId: "", paidOn: "2026-12-01", performedOn: "2026-11-30", band: "", reference: "",
  amount: 100000, kind: "Payment", notes: "", name: "", venue: "", recordedAt: "2026-12-01T10:00:00.000Z", ...overrides,
});

test("vouchers run per payment year without gaps and are never reissued", () => {
  const state = { payments: [
    payment({ paidOn: "2026-11-02", recordedAt: "2026-11-02T09:00:00.000Z" }),
    payment({ paidOn: "2026-10-30", recordedAt: "2026-11-03T09:00:00.000Z", voucher: "SB-2026-0007" }),
  ] };
  issueVouchers(state);
  assert.equal(state.payments[0].voucher, "SB-2026-0008");
  assert.equal(state.payments[1].voucher, "SB-2026-0007");
  const incoming = [payment({ paidOn: "2027-01-04" }), payment({ paidOn: "2026-12-31" }), payment({ paidOn: "2027-01-05" })];
  issueVouchers(state, incoming);
  assert.deepEqual(incoming.map(p => p.voucher), ["SB-2027-0001", "SB-2026-0009", "SB-2027-0002"]);
  state.payments.push(...incoming);
  const again = [payment({ paidOn: "2026-12-31" })];
  issueVouchers(state, again);
  assert.equal(again[0].voucher, "SB-2026-0010");
});

test("the accountant ledger lists every record with treatment and SKAT status, and no CPR", () => {
  const state = demoWorkspace();
  assert.ok(state.payments.every(p => /^SB-2026-\d{4}$/.test(p.voucher ?? "")));
  state.musicians[0].cpr = "010190-1234";
  state.musicians[1].payee = "Business";
  state.musicians[1].businessType = "Company";
  state.musicians[1].cvr = "12345678";
  state.musicians[2].residence = "Abroad";
  state.musicians[2].country = "Sweden";
  state.payments[3].voidReason = "Recorded twice";
  const [first] = state.payments;
  state.paymentReporting = {
    reviews: { [first.id]: { treatment: "b-income", payer: "12345678", periodStart: "2026-11-01", periodEnd: "2026-11-30", reviewedAt: "2026-11-07" } },
    batches: [{ id: "b", batch: "BA26-01", checksum: "", paymentIds: [first.id], month: "2026-11", venue: "v", payer: "12345678",
      reporter: "12345678", createdAt: "2026-11-08", receipt: { result: "accepted", reference: "R123", date: "2026-11-09", recordedAt: "2026-11-09" } }],
  };
  const rows = accountantLedgerRows(state, { year: "2026" });
  assert.equal(rows.length, state.payments.length);
  const column = (name: (typeof ledgerHeaders)[number]) => ledgerHeaders.indexOf(name);
  const byId = new Map(rows.map(row => [row.cells[column("Stagebook-ID")], row.cells]));
  const reported = byId.get(first.id)!;
  assert.equal(reported[column("Betalingstype")], "B-indkomst");
  assert.equal(reported[column("SKAT-status")], "Indberettet, kvittering R123 (09.11.2026)");
  assert.equal(reported[column("CPR/CVR")], "CPR registreret");
  assert.equal(reported[column("Betalingsdato")], "06.11.2026");
  const company = byId.get(state.payments[1].id)!;
  assert.equal(company[column("CPR/CVR")], "CVR 12345678");
  assert.equal(company[column("Betalingstype")], "Faktura (forslag)");
  assert.equal(company[column("SKAT-status")], "Indberettes ikke");
  assert.equal(company[column("Moms")], "Selskab, se faktura");
  assert.equal(reported[column("Moms")], "");
  state.musicians[1].businessType = "Sole trader";
  state.musicians[1].vatRegistered = "No";
  const trader = new Map(accountantLedgerRows(state, { year: "2026" }).map(row => [row.cells[column("Stagebook-ID")], row.cells])).get(state.payments[1].id)!;
  assert.equal(trader[column("Moms")], "Ikke momsregistreret");
  assert.equal(trader[column("Betalingstype")], "B-indkomst (forslag)");
  assert.equal(byId.get(state.payments[2].id)![column("Bopælsland")], "Sweden");
  const voided = byId.get(state.payments[3].id)!;
  assert.equal(voided[column("Betalt beløb")], "0,00");
  assert.equal(voided[column("Transaktion")], "Annulleret");
  const csv = accountantLedgerCsv(state, { year: "2026", month: "11" });
  assert.ok(!csv.includes("010190"));
  assert.equal(accountantLedgerRows(state, { year: "2025" }).length, 0);
});
