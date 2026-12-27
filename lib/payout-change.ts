import type { Workspace } from "./model.ts";

type Bank = { registration?: string; account?: string; iban?: string };

/** One bank account written one way, so an account typed as a Danish IBAN equals the same account typed as numbers. */
export function bankAccount({ registration, account, iban }: Bank) {
  const code = (iban ?? "").replace(/\s/g, "").toUpperCase();
  if (code) return /^DK\d{16}$/.test(code) ? code.slice(4) : code;
  const reg = (registration ?? "").replace(/\D/g, ""), number = (account ?? "").replace(/\D/g, "");
  return reg && number ? reg.padStart(4, "0") + number.padStart(10, "0") : "";
}

/** The booking a musician was last paid for, with the bank details used then. Undefined when they have not been paid before. */
export function lastPaidWith(state: Workspace, musicianId: string, exceptBookingId: string) {
  const paid = state.payments
    .filter((payment) => payment.musicianId === musicianId && payment.kind === "Payment" && !payment.voidReason && payment.bookingId !== exceptBookingId)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn) || b.recordedAt.localeCompare(a.recordedAt));
  for (const payment of paid) {
    const ref = state.bookings?.find(({ id }) => id === payment.bookingId)?.members
      .find((member) => member.id === payment.memberId && member.musicianId === musicianId)?.sensitiveRef;
    if (ref) return { ref, paidOn: payment.paidOn };
  }
}
