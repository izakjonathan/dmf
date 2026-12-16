import type { Musician, Payment, Workspace } from "./model.ts";

/**
 * SKAT reporting rules applied to Stagebook payment records.
 *
 * - A fee paid to a person living in Denmark is B-income reported on their CPR in eIndkomst.
 * - A sole trader without Danish VAT (moms) is B-income reported on the business CVR in eIndkomst.
 * - A sole trader charging Danish VAT, or a company (ApS, A/S), invoices the venue; nothing is reported.
 * - A person living abroad is reviewed separately by the accountant (AM-free B-income, field 38,
 *   needs their foreign TIN and birth date and is not built into the eIndkomst file yet).
 *
 * eIndkomst is due on the 10th of the month after payment, the 17th for payments made in
 * December, moved forward to Monday when the day falls on a weekend.
 */

export type SuggestedTreatment =
  | { treatment: "b-income"; reason: string }
  | { treatment: "invoice"; reason: string }
  | { treatment: "manual"; reason: string };

export function suggestedTreatment(person: Pick<Musician, "payee" | "businessType" | "residence" | "vatRegistered"> | undefined): SuggestedTreatment {
  if (!person) return { treatment: "manual", reason: "Musician record not found." };
  if (person.payee === "Business") {
    if (person.businessType === "Company")
      return { treatment: "invoice", reason: "Paid to a company. The company invoices; nothing is reported in eIndkomst." };
    if (person.businessType === "Sole trader" && person.vatRegistered === "Yes")
      return { treatment: "invoice", reason: "Paid to a sole trader that charges Danish VAT. It invoices; nothing is reported in eIndkomst." };
    if (person.businessType === "Sole trader" && person.vatRegistered === "No")
      return { treatment: "b-income", reason: "Paid to a sole trader without Danish VAT. B-income on the business CVR." };
    return { treatment: "manual", reason: "Paid to a business. Ask whether it is a sole trader and charges Danish VAT, then review again." };
  }
  if (person.residence === "Abroad")
    return { treatment: "manual", reason: "Lives outside Denmark. The accountant decides how it is reported." };
  return { treatment: "b-income", reason: "Paid to a person living in Denmark. B-income on their CPR." };
}

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** The eIndkomst deadline for payments made in `month` (YYYY-MM). */
export function eindkomstDeadline(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const december = monthNumber === 12;
  const due = new Date(Date.UTC(december ? year + 1 : year, december ? 0 : monthNumber, december ? 17 : 10));
  const weekday = due.getUTCDay();
  if (weekday === 6) due.setUTCDate(due.getUTCDate() + 2);
  if (weekday === 0) due.setUTCDate(due.getUTCDate() + 1);
  return iso(due);
}

export type ReportingMonth = {
  month: string;
  deadline: string;
  /** Payments that still need a decision or a filed eIndkomst batch. */
  open: number;
  /** Of those, payments reported in eIndkomst (on a CPR, or on a sole trader's CVR). */
  bIncome: number;
  /** Of those, payments the accountant handles (sole traders, abroad, unknown). */
  accountant: number;
  /** Individuals living in Denmark without a CPR on file. */
  missingCpr: number;
};

/** Open SKAT work per payment month, oldest first. Months with nothing open are left out. */
export function reportingMonths(state: Pick<Workspace, "payments" | "musicians" | "paymentReporting">): ReportingMonth[] {
  const reviews = state.paymentReporting?.reviews ?? {};
  const settled = new Set(
    (state.paymentReporting?.batches ?? [])
      .filter((batch) => !batch.discardedAt && batch.receipt && batch.receipt.result !== "rejected")
      .flatMap((batch) => batch.paymentIds),
  );
  const people = new Map(state.musicians.map((person) => [person.id, person]));
  const months = new Map<string, ReportingMonth>();
  for (const payment of state.payments as Payment[]) {
    if (payment.kind !== "Payment" || payment.voidReason || settled.has(payment.id)) continue;
    const review = reviews[payment.id];
    if (review && review.treatment !== "b-income") continue;
    const month = payment.paidOn.slice(0, 7);
    const entry = months.get(month) ?? {
      month, deadline: eindkomstDeadline(month), open: 0, bIncome: 0, accountant: 0, missingCpr: 0,
    };
    const person = people.get(payment.musicianId);
    const suggestion = review?.treatment ?? suggestedTreatment(person).treatment;
    entry.open++;
    if (suggestion === "b-income") {
      entry.bIncome++;
      if (person && person.payee !== "Business" && !(person.cprOnFile || person.cpr)) entry.missingCpr++;
    } else if (suggestion === "manual") entry.accountant++;
    else {
      entry.open--;
      continue;
    }
    months.set(month, entry);
  }
  return [...months.values()].filter((entry) => entry.open > 0).sort((a, b) => a.month.localeCompare(b.month));
}
