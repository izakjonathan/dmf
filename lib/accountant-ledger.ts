import type { Musician, Payment, Workspace } from "./model.ts";
import { reservedFiling, type TaxReview } from "./payment-reporting.ts";
import { suggestedTreatment } from "./reporting-deadlines.ts";
import { amountDkk, workbookReportCsv } from "./workbook-report-csv.ts";

/**
 * The accountant's ledger, built only from payments recorded in Stagebook.
 * One row per payment record, voided ones included so the voucher sequence has no gaps.
 * The columns start with the same 18 as the "Revisor" tab of the 2026 reporting workbook.
 * CPR numbers are never written here: the eIndkomst file is the only export that carries them.
 */

export const ledgerHeaders = [
  "Bilagsnummer", "Kontrakt-ID", "Koncertdato", "Spillested", "Bandnavn", "Musiker",
  "CPR/CVR", "Betalingstype", "Aftalt honorar", "Betalt beløb", "Betalingsdato",
  "Fakturanummer", "Moms", "Betalingsreference", "SKAT-status", "Kilde", "Bemærkninger", "Betalingsmodtager",
  "Modtagertype", "Bopælsland", "Transaktion", "Oprindeligt bilag", "Betalingsmetode", "Stagebook-ID",
] as const;

type LedgerState = Pick<Workspace, "payments" | "musicians" | "paymentReporting" | "contracts" | "venue">;

const danishDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) ? date.split("-").reverse().join(".") : date;

const treatmentLabel: Record<TaxReview["treatment"], string> = {
  "b-income": "B-indkomst",
  invoice: "Faktura",
  manual: "Revisor vurderer",
  "filed-elsewhere": "Indberettet andetsteds",
};

function recipientType(person?: Musician) {
  if (!person) return "Ukendt";
  if (person.payee === "Business")
    return person.businessType === "Company" ? "Selskab" : person.businessType === "Sole trader" ? "Enkeltmandsvirksomhed" : "Virksomhed, form mangler";
  return person.residence === "Abroad" ? "Person, bosat i udlandet" : "Person";
}

function recipientId(person?: Musician) {
  if (!person) return "";
  if (person.payee === "Business") return person.cvr ? "CVR " + person.cvr : "CVR mangler";
  if (person.residence === "Abroad") return "Udenlandsk modtager";
  return person.cprOnFile || person.cpr ? "CPR registreret" : "CPR mangler";
}

/** Whether the recipient charges Danish VAT. Only businesses are asked; individuals never charge it. */
function vatStatus(person?: Musician) {
  if (person?.payee !== "Business") return "";
  if (person.businessType === "Company") return "Selskab, se faktura";
  return person.vatRegistered === "Yes" ? "Momsregistreret" : person.vatRegistered === "No" ? "Ikke momsregistreret" : "Moms ikke oplyst";
}

function skatStatus(state: LedgerState, payment: Payment, review: TaxReview | undefined, treatment: TaxReview["treatment"]) {
  if (payment.kind === "Refund") return "Afstemmes mod oprindelig indberetning";
  if (review?.treatment === "filed-elsewhere")
    return `Indberettet andetsteds, kvittering ${review.receiptReference} (${danishDate(review.receiptDate)})`;
  const batch = reservedFiling(state as Workspace, payment.id);
  if (batch?.receipt) {
    const result = batch.receipt.result === "partial" ? "Delvist modtaget" : "Indberettet";
    return `${result}, kvittering ${batch.receipt.reference} (${danishDate(batch.receipt.date)})`;
  }
  if (batch) return `Fil ${batch.batch} dannet, afventer kvittering`;
  if (treatment === "invoice") return "Indberettes ikke";
  if (treatment === "manual") return "Revisor vurderer";
  return "Afventer";
}

function agreedFee(state: LedgerState, payment: Payment) {
  const contract = (state.contracts ?? []).find((entry) =>
    entry.paymentId === payment.id || (payment.memberId !== undefined && entry.memberId === payment.memberId && entry.bookingId === payment.bookingId));
  return { contractId: contract?.id ?? "", fee: contract?.offer.fee };
}

export function accountantLedgerRows(state: LedgerState, period: { year: string; month?: string }) {
  const prefix = period.year + (period.month ? "-" + period.month : "");
  const people = new Map(state.musicians.map((person) => [person.id, person]));
  const vouchers = new Map(state.payments.map((payment) => [payment.id, payment.voucher ?? ""]));
  const reviews = state.paymentReporting?.reviews ?? {};
  return state.payments
    .filter((payment) => payment.paidOn.startsWith(prefix))
    .sort((a, b) => (a.voucher ?? "~").localeCompare(b.voucher ?? "~") || a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id))
    .map((payment) => {
      const person = people.get(payment.musicianId);
      const review = reviews[payment.id];
      const treatment = review?.treatment ?? suggestedTreatment(person).treatment;
      const { contractId, fee } = agreedFee(state, payment);
      const voided = Boolean(payment.voidReason);
      const signed = payment.kind === "Refund" ? -payment.amount : payment.amount;
      return {
        voucher: payment.voucher ?? "",
        amount: voided ? 0 : signed,
        cells: [
          payment.voucher ?? "",
          contractId,
          danishDate(payment.performedOn),
          payment.venue,
          payment.band,
          payment.name,
          recipientId(person),
          payment.kind === "Refund" ? "Tilbagebetaling" : treatmentLabel[treatment] + (review ? "" : " (forslag)"),
          fee === undefined ? "" : amountDkk(fee),
          amountDkk(voided ? 0 : signed),
          danishDate(payment.paidOn),
          "",
          vatStatus(person),
          payment.reference,
          voided ? "Annulleret" : skatStatus(state, payment, review, treatment),
          payment.bookingId ? "Stagebook booking" : "Stagebook betaling",
          [voided ? "Annulleret: " + payment.voidReason : "", payment.notes].filter(Boolean).join(" · "),
          person?.payee === "Business" ? payment.name + " (virksomhed)" : payment.name,
          recipientType(person),
          person?.payee !== "Business" && person?.residence === "Abroad" ? person.country ?? "" : person ? "Danmark" : "",
          voided ? "Annulleret" : payment.kind === "Refund" ? "Tilbagebetaling" : "Betaling",
          payment.originalPaymentId ? vouchers.get(payment.originalPaymentId) ?? "" : "",
          payment.paymentType ?? "",
          payment.id,
        ],
      };
    });
}

export function accountantLedgerCsv(state: LedgerState, period: { year: string; month?: string }) {
  return workbookReportCsv([[...ledgerHeaders], ...accountantLedgerRows(state, period).map((row) => row.cells)]);
}
