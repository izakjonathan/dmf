import { z } from "zod";
import { accountantWorkbookCsv, honorariumClipsWorkbookCsv } from "./finance-workbook-reports.ts";
import { kkWorkbookCsv } from "./kk-workbook-reports.ts";
import { skatWorkbookCsv } from "./skat-workbook-reports.ts";
import { isIsoDate } from "./civil-date.ts";
import { reportingYear, type WorkbookReport } from "./workbook-report-options.ts";
import { openRecord, workspaceEncryptionKeys } from "./workspace-db-codec.ts";
import { workspaceDatabase } from "./workspace-db-http.ts";

const cell = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const row = z.record(z.string(), cell).refine(record => {
  const id = record["Kontrakt-ID"];
  return (typeof id === "string" && id.trim() !== "") || typeof id === "number";
});

export const reportingArchive = z.object({
  version: z.literal(1),
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  reportYear: z.string().regex(reportingYear),
  awardedClips: z.number().finite().nonnegative().nullable(),
  honoraria: z.array(row),
  concerts: z.array(row),
});

type ReportingArchive = z.infer<typeof reportingArchive>;
type Row = z.infer<typeof row>;

export const reportingContext = (venue: string) => ["stagebook-reporting-archive-v1", venue];

function text(row: Row, field: string) {
  const value = row[field];
  return typeof value === "number" || typeof value === "string" ? String(value) : "";
}

function numeric(row: Row, field: string) {
  const value = row[field];
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "number") throw new Error("Expected a numeric report cell.");
  return value;
}

function cents(row: Row, field: string) {
  const value = numeric(row, field);
  if (value === null) return null;
  const amount = Math.sign(value) * Math.round(Math.abs(value) * 100);
  if (!Number.isSafeInteger(amount)) throw new Error("Report amount is outside the supported range.");
  return amount;
}

function historicalHonorarium(row: Row) {
  return {
    contractId: text(row, "Kontrakt-ID"),
    performedOn: text(row, "Spilledato"),
    act: text(row, "Bandnavn"),
    venue: text(row, "Spillested"),
    musicianName: text(row, "Musikernavn"),
    recipientId: text(row, "CPR/CVR"),
    recipientIdType: text(row, "ID-type"),
    agreedAmountMinor: cents(row, "Honorar"),
    paymentCategory: text(row, "Betalingstype"),
    paidOn: text(row, "Udbetalingsdato"),
    reportingStatus: text(row, "Indberetningsstatus"),
    reviewStatus: text(row, "Kontrolstatus"),
    approvedClips: numeric(row, "Honorarklip godkendt") ?? 0,
    source: text(row, "Kilde"),
    notes: text(row, "Bemærkninger"),
    incomePeriodFrom: text(row, "Indkomstperiode fra"),
    incomePeriodTo: text(row, "Indkomstperiode til"),
    voucherNumber: text(row, "Bilagsnummer"),
    invoiceNumber: text(row, "Fakturanummer"),
    vatMinor: cents(row, "Moms"),
    paymentReference: text(row, "Betalingsreference"),
    selfReportedGender: text(row, "Køn (selvoplyst)"),
    paidAmountMinor: cents(row, "Betalt beløb"),
    payee: text(row, "Betalingsmodtager"),
    reportingSeNumber: text(row, "SE-nr. til eIndkomst"),
  };
}

function historicalConcert(row: Row) {
  return {
    contractId: text(row, "Kontrakt-ID"),
    performedOn: text(row, "Spilledato"),
    act: text(row, "Bandnavn"),
    venue: text(row, "Spillested"),
    ticketPriceMinor: cents(row, "Billetpris"),
    entranceIncomeMinor: cents(row, "Entréindtægt"),
    musicianCount: numeric(row, "Antal musikere"),
    tookPlace: text(row, "Afholdt") === "Ja",
    approvedClips: numeric(row, "Honorarklip godkendt") ?? 0,
  };
}

export function reportingArchiveSummary(archive: ReportingArchive) {
  const years = new Set([archive.reportYear]);
  for (const [rows, field] of [[archive.honoraria, "Udbetalingsdato"], [archive.concerts, "Spilledato"]] as const) {
    for (const row of rows) {
      const date = text(row, field);
      if (isIsoDate(date) && reportingYear.test(date.slice(0, 4))) years.add(date.slice(0, 4));
    }
  }
  return {
    year: archive.reportYear,
    years: [...years].sort().reverse(),
    honoraria: archive.honoraria.length,
    concerts: archive.concerts.length,
  };
}

export function archivedReportCsv(archive: ReportingArchive, report: WorkbookReport, year: string | null) {
  const honoraria = archive.honoraria.map(historicalHonorarium);
  if (report === "accountant") return accountantWorkbookCsv(honoraria);
  if (report === "skat-monthly" || report === "skat-annual") {
    return skatWorkbookCsv(
      honoraria.map(row => ({ ...row, paidAmountMinor: row.paidAmountMinor ?? 0 })),
      year ?? archive.reportYear,
      report === "skat-monthly" ? "monthly" : "annual",
    );
  }
  const concerts = archive.concerts.map(historicalConcert);
  if (report === "honorarium-clips")
    return honorariumClipsWorkbookCsv({ awardedClips: archive.awardedClips, concerts, honoraria });
  return kkWorkbookCsv(concerts, honoraria, year ?? archive.reportYear, report === "kk-first-half" ? "first-half" : "annual");
}

export async function readReportingArchive() {
  const query = workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");
  const [[venue, envelope] = []] = await query(
    "SELECT venue_id, envelope FROM stagebook_workspace.reporting_archive WHERE venue_id = stagebook_workspace.venue()",
  );
  if (!venue || !envelope) return null;
  return reportingArchive.parse(openRecord(JSON.parse(envelope), workspaceEncryptionKeys().payoutRing, reportingContext(venue)));
}

export async function recordReportExport(report: WorkbookReport, year: string | null) {
  const query = workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");
  await query(
    "INSERT INTO stagebook_workspace.report_exports (venue_id, report, reporting_year) VALUES (stagebook_workspace.venue(), $1, $2)",
    [report, year],
  );
}
