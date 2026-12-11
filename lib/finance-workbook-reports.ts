import { amountDkk, workbookReportCsv } from "./workbook-report-csv.ts";

export type AccountantHonorarium = {
  voucherNumber: string;
  contractId: string;
  performedOn: string;
  venue: string;
  act: string;
  musicianName: string;
  recipientId: string;
  paymentCategory: string;
  agreedAmountMinor: number | null;
  paidAmountMinor: number | null;
  paidOn: string;
  invoiceNumber: string;
  vatMinor: number | null;
  paymentReference: string;
  reportingStatus: string;
  source: string;
  notes: string;
  payee: string;
};

const accountantHeaders = [
  "Bilagsnummer", "Kontrakt-ID", "Koncertdato", "Spillested", "Bandnavn", "Musiker",
  "CPR/CVR", "Betalingstype", "Aftalt honorar", "Betalt beløb", "Betalingsdato",
  "Fakturanummer", "Moms", "Betalingsreference", "SKAT-status", "Kilde", "Bemærkninger", "Betalingsmodtager",
];

function moneyCell(value: number | null) {
  if (value === null) return "";
  if (!Number.isSafeInteger(value)) throw new Error("Report amounts must be in whole øre.");
  return amountDkk(value);
}

export function accountantWorkbookCsv(honoraria: readonly AccountantHonorarium[]) {
  return workbookReportCsv([accountantHeaders, ...honoraria.filter(row => row.contractId !== "").map(row => [
    row.voucherNumber, row.contractId, row.performedOn, row.venue, row.act, row.musicianName,
    row.recipientId, row.paymentCategory, moneyCell(row.agreedAmountMinor), moneyCell(row.paidAmountMinor),
    row.paidOn, row.invoiceNumber, moneyCell(row.vatMinor), row.paymentReference, row.reportingStatus,
    row.source, row.notes, row.payee,
  ])]);
}

const clipNumber = new Intl.NumberFormat("da-DK", { useGrouping: false, maximumFractionDigits: 12 });

export function honorariumClipsWorkbookCsv({
  awardedClips, concerts, honoraria,
}: {
  awardedClips: number | null;
  concerts: readonly { approvedClips: number }[];
  honoraria: readonly { approvedClips: number; selfReportedGender: string }[];
}) {
  const concertClips = concerts.reduce((sum, row) => sum + row.approvedClips, 0);
  const performerClips = honoraria.reduce((sum, row) => sum + row.approvedClips, 0);
  const byGender = (gender: string) => honoraria.reduce((sum, row) =>
    row.selfReportedGender.toLocaleLowerCase("da") === gender ? sum + row.approvedClips : sum, 0);
  const men = byGender("mand");
  const women = byGender("kvinde");
  const nonBinary = byGender("non-binær");
  const count = (value: number | null) => {
    if (value === null) return "";
    if (!Number.isFinite(value)) throw new Error("Report clip counts must be finite.");
    return clipNumber.format(Object.is(value, -0) ? 0 : value);
  };
  return workbookReportCsv([
    ["Nøgletal", "Antal"],
    ["Bevilgede klip", count(awardedClips)],
    ["Godkendte klip", count(concertClips)],
    ["Resterende klip", count(awardedClips === null ? null : awardedClips - concertClips)],
    ["Klip – mænd", count(men)],
    ["Klip – kvinder", count(women)],
    ["Klip – non-binær", count(nonBinary)],
    ["Klip – uoplyst/andet", count(performerClips - (men + women + nonBinary))],
    ["Difference koncert-/musikerniveau", count(concertClips - performerClips)],
  ]);
}
