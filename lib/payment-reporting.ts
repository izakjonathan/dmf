import { z } from "zod";
import { copenhagenDateTime, isIsoDate } from "./civil-date.ts";
import { eindkomstSeNumber, makeEindkomstFile, type FilingMode } from "./eindkomst.ts";
import type { Payment, Workspace } from "./model.ts";
import { buildHonorariumReport } from "./tax-report.ts";
import { suggestedTreatment } from "./reporting-deadlines.ts";

export const treatments = {
  "b-income": "Danish AM-liable B-income",
  invoice: "Company invoice",
  manual: "Separate reporting or payroll",
  "filed-elsewhere": "Already filed outside Stagebook",
} as const;

const date = z.string().refine(value => isIsoDate(value) && value >= "1900-01-01", "Enter a valid date from 1900 onward.");
const receiptReference = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,63}$/, "Enter the authority receipt reference.");
export const taxReviewInput = z.discriminatedUnion("treatment", [
  z.object({ treatment: z.literal("b-income"), payer: z.string().regex(/^(?!0{8}$)\d{8}$/, "Enter the registered eight-digit pligt-SE number."),
    periodStart: date, periodEnd: date, confirmed: z.literal(true) }),
  z.object({ treatment: z.literal("invoice") }),
  z.object({ treatment: z.literal("manual") }),
  z.object({ treatment: z.literal("filed-elsewhere"), receiptReference, receiptDate: date }),
]);

export const receiptInput = z.object({
  result: z.enum(["accepted", "rejected", "partial"]),
  reference: receiptReference,
  date,
});

export type TaxReview = Omit<Extract<z.infer<typeof taxReviewInput>, { treatment: "b-income" }>, "confirmed"> & {
  reviewedAt: string;
} | Exclude<z.infer<typeof taxReviewInput>, { treatment: "b-income" }> & { reviewedAt: string };

export type FilingBatch = {
  id: string;
  batch: string;
  checksum: string;
  paymentIds: string[];
  month: string;
  venue: string;
  payer: string;
  reporter: string;
  createdAt: string;
  discardedAt?: string;
  receipt?: z.infer<typeof receiptInput> & { recordedAt: string };
};

export type PaymentReporting = { reviews: Record<string, TaxReview>; batches: FilingBatch[] };

export class PaymentReportingError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function eligiblePayment(state: Workspace, id: string, today: string) {
  const payments = state.payments.filter(payment => payment.id === id);
  const payment = payments[0];
  const profile = payment && state.musicians.find(person => person.id === payment.musicianId);
  if (payments.length !== 1 || payment.kind !== "Payment" || !profile || profile.retainedAnonymouslyAt ||
      payment.paidOn > today ||
      !buildHonorariumReport([payment], { year: payment.paidOn.slice(0, 4) }).rows.length)
    throw new PaymentReportingError("Choose a current, eligible payment record.", 409);
  return payment;
}

export function reservedFiling(state: Workspace, paymentId: string) {
  return state.paymentReporting?.batches.find(batch => !batch.discardedAt && batch.receipt?.result !== "rejected" && batch.paymentIds.includes(paymentId));
}

export function saveTaxReview(state: Workspace, id: string, input: z.infer<typeof taxReviewInput>, today: string, at: string) {
  const payment = eligiblePayment(state, id, today);
  if (reservedFiling(state, id)) throw new PaymentReportingError("Resolve the existing eIndkomst batch before changing this review.", 409);
  if (state.paymentReporting?.reviews[id]?.treatment === "filed-elsewhere" && input.treatment !== "filed-elsewhere")
    throw new PaymentReportingError("This payment was recorded as filed outside Stagebook. Reconcile corrections in TastSelv.", 409);
  let review: TaxReview;
  if (input.treatment === "b-income") {
    const { treatment, payer, periodStart, periodEnd } = input;
    if (periodEnd < periodStart)
      throw new PaymentReportingError("The work period end must be on or after the start.");
    review = { treatment, payer, periodStart, periodEnd, reviewedAt: at };
  } else {
    if (input.treatment === "filed-elsewhere" && (input.receiptDate < payment.paidOn || input.receiptDate > today))
      throw new PaymentReportingError("Enter a receipt date between the recorded payment date and today.");
    review = { ...input, reviewedAt: at };
  }
  state.paymentReporting ??= { reviews: {}, batches: [] };
  state.paymentReporting.reviews[id] = review;
}

export function filingSelection(state: Workspace, paymentIds: string[], today: string, existing?: FilingBatch) {
  if (new Set(paymentIds).size !== paymentIds.length)
    throw new PaymentReportingError("Select distinct payment records.");
  const reviews = state.paymentReporting?.reviews;
  const entries = paymentIds.map(id => {
    const payment = eligiblePayment(state, id, today);
    if (!existing && state.payments.some(refund => refund.kind === "Refund" && !refund.voidReason && refund.originalPaymentId === id))
      throw new PaymentReportingError("A selected payment has a linked refund. Reconcile it separately in TastSelv before filing.", 409);
    const review = reviews?.[id];
    const reserved = reservedFiling(state, id);
    if (!review || review.treatment !== "b-income" || (reserved && reserved.id !== existing?.id))
      throw new PaymentReportingError("Select reviewed B-income payments that are available for this file.", 409);
    const person = state.musicians.find(entry => entry.id === payment.musicianId);
    // A sole trader without VAT is reported on the business CVR, not a CPR.
    const cvr = person?.payee === "Business" ? person.cvr : undefined;
    if (person?.payee === "Business" && (person.businessType !== "Sole trader" || person.vatRegistered !== "No" || !cvr))
      throw new PaymentReportingError(`${payment.name} is paid to a business. Only a sole trader without Danish VAT, with a CVR on file, can be reported in eIndkomst.`, 409);
    return { payment, review, cvr };
  });
  const first = entries[0];
  if (!first) throw new PaymentReportingError("Select at least one reviewed payment.");
  const payer = first.review.payer;
  const venue = first.payment.venue;
  const month = first.payment.paidOn.slice(0, 7);
  if (entries.some(({ payment, review }) =>
      payment.paidOn.slice(0, 7) !== month || payment.venue !== venue || review.payer !== payer))
    throw new PaymentReportingError("Select payments from one reporting SE number, venue and payment month.");
  return { entries, payer, month, venue };
}

export async function makeReviewedFiling({
  selection, savedCprs, manualCprs, reporter, mode, today, attempt,
}: {
  selection: ReturnType<typeof filingSelection>;
  savedCprs: ReadonlyMap<string, string>;
  manualCprs: ReadonlyMap<string, string>;
  reporter: string;
  mode: FilingMode;
  today: string;
  attempt: string;
}) {
  const { entries, payer } = selection;
  if (entries.some(({ payment, cvr }) => cvr && manualCprs.get(payment.id)))
    throw new PaymentReportingError("A sole trader is filed on the business CVR. Leave the CPR field empty for that payment.");
  if (entries.some(({ payment, cvr }) => !cvr && !manualCprs.get(payment.id) && !savedCprs.get(payment.id)))
    throw new PaymentReportingError("A selected payment has no stored CPR. Enter the verified CPR for that payment in the file form.");
  try {
    return await makeEindkomstFile({
      payer, reporter: eindkomstSeNumber(reporter || payer), mode, today, attempt,
      entries: entries.map(({ payment, review, cvr }) => ({
        id: payment.id, musicianId: payment.musicianId, amount: payment.amount, paidOn: payment.paidOn,
        periodStart: review.periodStart, periodEnd: review.periodEnd, approved: true,
        ...(cvr ? { recipientCvr: cvr } : { recipientCpr: manualCprs.get(payment.id) || savedCprs.get(payment.id) || "" }),
      })),
    });
  } catch (issue) {
    throw new PaymentReportingError(issue instanceof Error ? issue.message : "The eIndkomst file could not be prepared.");
  }
}

export function saveFilingReceipt(state: Workspace, batch: FilingBatch, input: z.infer<typeof receiptInput>, today: string, at: string) {
  if (batch.receipt || batch.discardedAt) throw new PaymentReportingError("This batch is already resolved.", 409);
  const createdDate = copenhagenDateTime(new Date(batch.createdAt)).date;
  if (input.date < createdDate || input.date > today)
    throw new PaymentReportingError("The receipt date must be between preparation and today.");
  if (state.paymentReporting?.batches.some(entry => entry.receipt?.reference === input.reference && entry.payer === batch.payer))
    throw new PaymentReportingError("This receipt reference is already recorded for this payer.", 409);
  batch.receipt = { ...input, recordedAt: at };
}

export function paymentReportingView(state: Workspace) {
  return {
    revision: state.revision,
    reviews: state.paymentReporting?.reviews ?? {},
    /** Prefill for unreviewed payments, from what the musician told us at registration. */
    suggestions: Object.fromEntries(state.payments.filter(payment => payment.kind === "Payment" && !state.paymentReporting?.reviews[payment.id])
      .map(payment => [payment.id, suggestedTreatment(state.musicians.find(person => person.id === payment.musicianId))])),
    payer: state.venue.seNumber || state.venue.cvr,
    batches: (state.paymentReporting?.batches ?? []).map(({ checksum, ...batch }) => batch).reverse(),
  };
}

export function reportingCprTarget(state: Workspace, payment: Payment) {
  const booking = state.bookings?.find(entry => entry.id === payment.bookingId);
  const member = booking?.members.find(entry => entry.id === payment.memberId && entry.paymentId === payment.id);
  if (member && member.musicianId !== payment.musicianId) return undefined;
  return member?.sensitiveRef ?? state.musicians.find(person => person.id === payment.musicianId)?.sensitiveRef;
}
