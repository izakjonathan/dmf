import { isIsoDate } from "./civil-date.ts";
import { amountDkk, workbookReportCsv } from "./workbook-report-csv.ts";

export type SkatHonorarium = {
  contractId: string;
  musicianName: string;
  recipientId: string;
  recipientIdType: string;
  paymentCategory: string;
  paidOn: string;
  paidAmountMinor: number;
  incomePeriodFrom: string;
  incomePeriodTo: string;
  reportingSeNumber: string;
  reportingStatus: string;
  reviewStatus: string;
};

const monthlyHeaders = [
  "Udbetalingsmåned", "Musikernavn", "CPR/CVR", "Honorar", "Udbetalingsdato",
  "Indkomstperiode fra", "Indkomstperiode til", "SE-nr.", "Indberetningsstatus", "Kontrakt-ID",
];

function approvedBIncome(row: SkatHonorarium, year: string) {
  return row.paymentCategory === "B-indkomst" && row.reviewStatus === "Godkendt" &&
    Number.isSafeInteger(row.paidAmountMinor) && row.paidAmountMinor > 0 &&
    isIsoDate(row.paidOn) && row.paidOn.startsWith(year + "-");
}

function readyForMonthlyReview(row: SkatHonorarium) {
  return row.contractId !== "" && row.recipientIdType === "CPR" &&
    /^\d{6}-?\d{4}$/.test(row.recipientId) && row.reportingStatus === "Afventer" &&
    row.reportingSeNumber.trim() !== "" && isIsoDate(row.incomePeriodFrom) &&
    isIsoDate(row.incomePeriodTo) && row.incomePeriodTo >= row.incomePeriodFrom;
}

export function skatWorkbookCsv(honoraria: readonly SkatHonorarium[], year: string, view: "monthly" | "annual") {
  if (!/^\d{4}$/.test(year)) throw new Error("Choose a four-digit reporting year.");
  const approved = honoraria.filter(row => approvedBIncome(row, year));

  if (view === "monthly") {
    return workbookReportCsv([monthlyHeaders, ...approved.filter(readyForMonthlyReview).map(row => [
      row.paidOn.slice(0, 7), row.musicianName, row.recipientId, amountDkk(row.paidAmountMinor),
      row.paidOn, row.incomePeriodFrom, row.incomePeriodTo, row.reportingSeNumber,
      row.reportingStatus, row.contractId,
    ])]);
  }

  const totals = new Map<string, { recipientId: string; musicianName: string; amount: number }>();
  for (const { recipientId, musicianName, paidAmountMinor } of approved) {
    const key = JSON.stringify([recipientId, musicianName]);
    const entry = totals.get(key) ?? { recipientId, musicianName, amount: 0 };
    entry.amount += paidAmountMinor;
    if (!Number.isSafeInteger(entry.amount)) throw new Error("Annual amount exceeds the supported range.");
    totals.set(key, entry);
  }
  const rows = [...totals.values()].sort((a, b) =>
    a.recipientId.localeCompare(b.recipientId, "da") || a.musicianName.localeCompare(b.musicianName, "da"));
  return workbookReportCsv([
    ["CPR/CVR", "Musikernavn", "Udbetalt B-indkomst " + year],
    ...rows.map(({ recipientId, musicianName, amount }) => [recipientId, musicianName, amountDkk(amount)]),
  ]);
}
