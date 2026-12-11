import assert from "node:assert/strict";
import test from "node:test";
import { skatWorkbookCsv, type SkatHonorarium } from "../lib/skat-workbook-reports.ts";

const first: SkatHonorarium = {
  contractId: "Synthetic contract",
  musicianName: "Example Musician",
  recipientId: "010190-1234",
  recipientIdType: "CPR",
  paymentCategory: "B-indkomst",
  paidOn: "2026-01-03",
  paidAmountMinor: 315025,
  incomePeriodFrom: "2025-12-30",
  incomePeriodTo: "2025-12-30",
  reportingSeNumber: "01234567",
  reportingStatus: "Afventer",
  reviewStatus: "Godkendt",
};

test("monthly SKAT matches the workbook headers and queues only reviewed, pending CPR honoraria", () => {
  const excluded = [
    { reportingStatus: "Indberettet" }, { reviewStatus: "Afventer" },
    { paymentCategory: "Faktura" }, { recipientIdType: "CVR" },
    { recipientId: "" }, { incomePeriodTo: "2025-12-29" },
    { reportingSeNumber: "" }, { paidAmountMinor: 0 }, { paidOn: "2027-01-03" },
  ].map((patch) => ({ ...first, ...patch }));
  assert.equal(skatWorkbookCsv([first, ...excluded], "2026", "monthly"),
    '\uFEFF"Udbetalingsmåned";"Musikernavn";"CPR/CVR";"Honorar";"Udbetalingsdato";"Indkomstperiode fra";"Indkomstperiode til";"SE-nr.";"Indberetningsstatus";"Kontrakt-ID"\r\n' +
    '"2026-01";"Example Musician";"010190-1234";"3150,25";"2026-01-03";"2025-12-30";"2025-12-30";"01234567";"Afventer";"Synthetic contract"\r\n');
});

test("annual SKAT includes filed payments and groups approved positive B-income by identifier and name", () => {
  const records = [
    first,
    { ...first, paidAmountMinor: 10050, reportingStatus: "Indberettet" },
    { ...first, musicianName: "Second display name", paidAmountMinor: 100 },
    { ...first, reviewStatus: "Afventer" },
    { ...first, paidAmountMinor: -100 },
    { ...first, paidOn: "2025-12-31" },
    { ...first, paymentCategory: "Faktura" },
  ];
  assert.equal(skatWorkbookCsv(records, "2026", "annual"),
    '\uFEFF"CPR/CVR";"Musikernavn";"Udbetalt B-indkomst 2026"\r\n' +
    '"010190-1234";"Example Musician";"3250,75"\r\n' +
    '"010190-1234";"Second display name";"1,00"\r\n');
});

test("SKAT CSV escapes formulas and does not infer a reporting year", () => {
  assert.match(skatWorkbookCsv([{ ...first, musicianName: '=2+2 "Test"' }], "2026", "monthly"), /"'=2\+2 ""Test"""/);
  assert.throws(() => skatWorkbookCsv([first], "26", "monthly"), /four-digit/);
});
