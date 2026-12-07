import { tariff } from "./model.ts";

export type HonorariumPayment = {
  id: string;
  musicianId: string;
  name: string;
  band: string;
  venue: string;
  paidOn: string;
  performedOn: string;
  kind: "Payment" | "Refund";
  amount: number;
  voidReason?: string;
  bookingId?: string;
  paymentType?: string;
};
type Period = { year: string; month?: string; venue?: string };

const taggedTest = (value: string) => /^\s*\[test\]/i.test(value);
function actualDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

export function buildHonorariumReport(payments: readonly HonorariumPayment[], period: Period) {
  const prefix = period.year + (period.month ? "-" + period.month : "");
  const scope = payments.filter((payment) =>
    payment.paidOn.slice(0, prefix.length) === prefix &&
    (!period.venue || payment.venue === period.venue),
  );
  const ids = new Map<string, number>();
  for (const payment of scope) ids.set(payment.id, (ids.get(payment.id) || 0) + 1);
  let voided = 0, tests = 0, needsReview = 0;
  const rows = scope.flatMap((payment) => {
    if (payment.voidReason) { voided++; return []; }
    if (taggedTest(payment.band) || taggedTest(payment.name)) { tests++; return []; }
    if (!actualDate(payment.paidOn) || !payment.id || ids.get(payment.id) !== 1 ||
        !Number.isSafeInteger(payment.amount) || payment.amount <= 0 ||
        !["Payment", "Refund"].includes(payment.kind)) { needsReview++; return []; }
    const benchmark = payment.bookingId && payment.kind === "Payment" && actualDate(payment.performedOn)
      ? tariff(payment.performedOn) || null : null;
    // Explicit projection: no notes, emails, bank details, CPR or delivery links.
    const { id, musicianId, name, band, venue, paidOn, performedOn, kind, amount, paymentType } = payment;
    return [{ id, musicianId, name, band, venue, paidOn, performedOn, kind, amount, paymentType, benchmark }];
  }).sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const months = new Map<string, { month: string; count: number; paid: number; refunds: number }>();
  for (const row of rows) {
    const month = row.paidOn.slice(0, 7);
    const group = months.get(month) ?? { month, count: 0, paid: 0, refunds: 0 };
    if (row.kind === "Payment") { group.paid += row.amount; group.count++; }
    else group.refunds += row.amount;
    months.set(month, group);
  }
  return {
    rows, voided, tests, needsReview,
    months: [...months.values()],
    paid: rows.reduce((sum, row) => sum + (row.kind === "Payment" ? row.amount : 0), 0),
    refunds: rows.reduce((sum, row) => sum + (row.kind === "Refund" ? row.amount : 0), 0),
  };
}

function csvCell(value: string, neutralize = true) {
  // Avoid executing spreadsheet formulas supplied through an act or display name.
  const text = neutralize && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function honorariumReviewCsv(report: ReturnType<typeof buildHonorariumReport>) {
  const kroner = (amount: number) => (amount / 100).toFixed(2).replace(".", ",");
  return "\uFEFF" + [
    ["Record ID", "Venue", "Musician", "Musician ref.", "Act", "Performance date",
      "Paid date", "Paid month", "Transaction", "Amount DKK", "Payment method",
      "Stagebook DMF reference DKK (not reportable amount)", "Review before filing"].map((v) => csvCell(v)).join(";"),
    ...report.rows.map((row) => [
      row.id, row.venue, row.name, row.musicianId, row.band, row.performedOn, row.paidOn,
      row.paidOn.slice(0, 7), row.kind, row.kind === "Refund" ? kroner(-row.amount) : kroner(row.amount),
      row.paymentType || "", row.benchmark === null ? "" : kroner(row.benchmark),
      row.kind === "Refund" ? "Reconcile separately against the original filing" : "Check payer, recipient, tax treatment and prior filings",
    ].map((v, index) => csvCell(v, index !== 9)).join(";")),
  ].join("\r\n") + "\r\n";
}
