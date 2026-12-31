import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { paymentTotalsCsv } from "../lib/control-center.ts";
import { makeEindkomstFile } from "../lib/eindkomst.ts";
import { accountantWorkbookCsv, honorariumClipsWorkbookCsv } from "../lib/finance-workbook-reports.ts";
import { kkWorkbookCsv } from "../lib/kk-workbook-reports.ts";
import { isoWeek } from "../lib/basics.ts";
import { skatWorkbookCsv } from "../lib/skat-workbook-reports.ts";
import { buildHonorariumReport, honorariumReviewCsv } from "../lib/tax-report.ts";

const output = process.argv[2];
if (!output || process.argv.length !== 3) throw new Error("Provide a new private output directory.");

const year = "2026";
const venue = "Fictional Venue";
const payer = "00000001";
const concerts = [
  { contractId: "DEMO-JUNE", performedOn: "2026-06-30", act: "Fictional June Duo", venue,
    ticketPriceMinor: 0, entranceIncomeMinor: 0, musicianCount: 2, tookPlace: true, approvedClips: 2 },
  { contractId: "DEMO-JULY", performedOn: "2026-07-01", act: "Fictional July Act", venue,
    ticketPriceMinor: 10000, entranceIncomeMinor: 350000, musicianCount: 2, tookPlace: true, approvedClips: 1.5 },
  { contractId: "DEMO-CANCELLED", performedOn: "2026-06-29", act: "Fictional Cancelled Act", venue,
    ticketPriceMinor: null, entranceIncomeMinor: null, musicianCount: 1, tookPlace: false, approvedClips: 1 },
  { contractId: "DEMO-NO-GRANT", performedOn: "2026-06-28", act: "Fictional Unfunded Act", venue,
    ticketPriceMinor: null, entranceIncomeMinor: null, musicianCount: 1, tookPlace: true, approvedClips: 0 },
];

function entry(id, concert, options) {
  const { paidOn, paidAmountMinor, musicianName } = options;
  return {
    id, musicianId: options.musicianId ?? id, voucherNumber: "DEMO-" + id,
    contractId: concert.contractId, performedOn: concert.performedOn, act: concert.act, venue,
    musicianName, recipientId: options.recipientId ?? "", recipientIdType: options.recipientIdType ?? "CPR",
    paymentCategory: options.paymentCategory ?? "B-indkomst", paidOn, paidAmountMinor,
    agreedAmountMinor: options.agreedAmountMinor ?? paidAmountMinor,
    incomePeriodFrom: concert.performedOn, incomePeriodTo: concert.performedOn,
    reportingSeNumber: payer, reportingStatus: options.reportingStatus ?? "Afventer",
    reviewStatus: "Godkendt", approvedClips: options.approvedClips ?? 0,
    selfReportedGender: options.selfReportedGender ?? "",
    invoiceNumber: options.invoiceNumber ?? "", vatMinor: options.vatMinor ?? null,
    paymentReference: paidOn ? "DEMO-PAYMENT-" + id : "", source: "Fictional rehearsal",
    notes: options.notes ?? "", payee: musicianName,
  };
}
const honoraria = [
  entry("P1", concerts[0], { musicianName: "Example Musician A", recipientId: "310200-0001",
    paidOn: "2026-07-01", paidAmountMinor: 150050, approvedClips: 1, selfReportedGender: "Mand" }),
  entry("P2", concerts[0], { musicianName: "Example Musician B", recipientId: "310200-0002",
    paidOn: "2026-06-30", paidAmountMinor: 125000, reportingStatus: "Indberettet",
    approvedClips: 1, selfReportedGender: "Kvinde" }),
  entry("P3", concerts[1], { musicianName: "Example Invoice Business", recipientId: "00000002", recipientIdType: "CVR",
    paymentCategory: "Faktura", paidOn: "2026-07-02", paidAmountMinor: 200000, approvedClips: 0.5,
    invoiceNumber: "DEMO-INVOICE-1", vatMinor: 40000 }),
  entry("P4", concerts[1], { musicianName: "Example Musician C", recipientId: "310200-0003",
    paidOn: "2026-07-02", paidAmountMinor: 99950, approvedClips: 1, selfReportedGender: "Non-binær" }),
  entry("P5", concerts[1], { musicianName: "Example Invoice Business", musicianId: "P3", recipientId: "00000002",
    recipientIdType: "CVR", paymentCategory: "Faktura", paidOn: "2026-07-02", paidAmountMinor: -10000,
    notes: "Fictional refund" }),
  entry("P6", concerts[1], { musicianName: "Example Unpaid Musician", recipientId: "310200-0004",
    paidOn: "", paidAmountMinor: null, agreedAmountMinor: 75000 }),
];
const paidHonoraria = honoraria.filter(row => row.paidAmountMinor !== null);
const payments = paidHonoraria.map(row => ({
  id: row.id, musicianId: row.musicianId, name: row.musicianName, band: row.act, venue,
  paidOn: row.paidOn, performedOn: row.performedOn,
  amount: Math.abs(row.paidAmountMinor),
  kind: row.paidAmountMinor < 0 ? "Refund" : "Payment",
  paymentType: "Bank transfer",
}));
payments.push(
  { ...payments[0], id: "VOID", amount: 990000, voidReason: "Fictional void" },
  { ...payments[0], id: "TAGGED", amount: 990000, band: "[TEST] Excluded payment" },
);

const awardedClips = 6;
const monthly = skatWorkbookCsv(honoraria, year, "monthly");
const annual = skatWorkbookCsv(honoraria, year, "annual");
const halfGrant = kkWorkbookCsv(concerts, honoraria, year, "first-half");
const annualGrant = kkWorkbookCsv(concerts, honoraria, year, "annual");
const clips = honorariumClipsWorkbookCsv({ awardedClips, concerts, honoraria });
const accountant = accountantWorkbookCsv(honoraria);
const review = buildHonorariumReport(payments, { year });
assert.equal(review.paid, 575000);
assert.equal(review.refunds, 10000);
assert.equal(review.tests, 1);
assert.equal(review.voided, 1);
const workingCsv = honorariumReviewCsv(review);
assert.ok(!workingCsv.includes("310200"));
assert.equal(monthly.trimEnd().split("\r\n").length, 3);
assert.match(monthly, /"1500,50"/);
assert.match(monthly, /"999,50"/);
assert.doesNotMatch(monthly, /Example Musician B|Invoice Business/);
assert.match(annual, /"1250,00"/);
assert.equal(annual.trimEnd().split("\r\n").length, 4);
assert.match(halfGrant, /"2750,50";"2";"2";"1375,25"/);
assert.doesNotMatch(halfGrant, /July|Cancelled|Unfunded/);
assert.match(annualGrant, /"2899,50";"2";"1,5";"1449,75"/);
assert.match(clips, /"Resterende klip";"1,5"/);
assert.match(clips, /"Klip – uoplyst\/andet";"0,5"/);
assert.match(clips, /"Difference koncert-\/musikerniveau";"1"/);
assert.equal(accountant.trimEnd().split("\r\n").length, 7);
assert.match(accountant, /"-100,00"/);
assert.match(accountant, /"750,00";"";""/);

const entries = honoraria.filter(row => ["P1", "P4"].includes(row.id)).map(row => ({
  id: row.id, musicianId: row.musicianId, recipientCpr: row.recipientId, paidOn: row.paidOn,
  periodStart: row.incomePeriodFrom, periodEnd: row.incomePeriodTo, amount: row.paidAmountMinor, approved: true,
}));
const filing = await makeEindkomstFile({ payer, mode: "T", entries, today: "2026-12-10" });
assert.equal(filing.rowCount, 2);
assert.match(filing.csv, /;T;00000001;/);
assert.match(filing.csv, /20260630;20260630;20260701;B;05;/);
assert.equal(filing.csv, (await makeEindkomstFile({ payer, mode: "T", entries, today: "2026-12-10" })).csv);

const exports = new Map([
  ["01-skat-monthly.csv", monthly], ["02-skat-annual.csv", annual],
  ["03-kk-first-half.csv", halfGrant], ["04-kk-annual.csv", annualGrant],
  ["05-honorarklip.csv", clips], ["06-revisor.csv", accountant], ["07-honorarium-review.csv", workingCsv],
  ["08-eindkomst-TEST.csv", filing.csv],
]);
const totalRows = payments.filter(payment => !payment.voidReason);
for (const [index, period] of ["week", "month", "year"].entries()) {
  const groups = new Map();
  for (const payment of totalRows) {
    const key = period === "week" ? isoWeek(payment.paidOn) : payment.paidOn.slice(0, period === "month" ? 7 : 4);
    groups.set(key, (groups.get(key) ?? 0) + (payment.kind === "Refund" ? -payment.amount : payment.amount));
  }
  // The existing general Reports screen includes tagged entries and excludes voids.
  assert.equal([...groups.values()].reduce((sum, amount) => sum + amount, 0), 1555000);
  exports.set(`${String(index + 9).padStart(2, "0")}-payment-totals-${period}.csv`, paymentTotalsCsv(period, groups));
}

await mkdir(output, { mode: 0o700 });
async function save(name, value) {
  await writeFile(join(output, name), value, { encoding: "utf8", mode: 0o600, flag: "wx" });
}
await save("demo-source.json", JSON.stringify({ year, awardedClips, concerts, honoraria, payments }, null, 2) + "\n");
for (const [name, csv] of exports) await save(name, csv);
await save("README.txt", [
  "STAGEBOOK REPORTING REHEARSAL — FICTIONAL DATA ONLY",
  "All recipients, identity numbers, reporting numbers and payments are fictional. Do not upload.",
  "The eIndkomst file is Test mode and was checked locally. It was never sent to Skattestyrelsen.",
  "The six workbook views are CSV counterparts. The original workbook layouts remain separate.",
  "The fixture includes a cancelled concert with clips to show the reconciliation difference between concert and musician totals.",
  "The fixture also contains a tagged payment. General payment totals include it, while the tax review excludes it, matching the current app.",
].join("\n") + "\n");
console.log(`Generated and reconciled ${exports.size} report files using fictional records.`);
