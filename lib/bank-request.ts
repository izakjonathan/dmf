import { z } from "zod";
import { activeBooking, type Booking, type BookingVerification } from "./bookings.ts";
import { longDate, validIban } from "./basics.ts";
import type { Workspace } from "./model.ts";

/*
 * A private link that lets one musician fill in a missing bank account after the contract is signed, when the booking's own
 * link is closed. It changes the account and nothing else: not the booking, not the contract. It works once, for seven days.
 */

const days = 7;
const spaceless = z.string().trim().max(100).default("").transform((value) => value.replace(/\s+/g, ""));

export const bankDetailsSchema = z.object({
  registration: spaceless, account: spaceless, iban: spaceless.transform((value) => value.toUpperCase()),
}).superRefine((value, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (value.iban) {
    if (value.registration || value.account) issue("iban", "Choose either IBAN or Danish bank details.");
    else if (!validIban(value.iban)) issue("iban", "Enter a valid IBAN.");
    return;
  }
  if (!/^\d{4}$/.test(value.registration)) issue("registration", "Enter the four-digit bank registration number.");
  if (!/^\d{6,10}$/.test(value.account)) issue("account", "Enter a bank account number with 6–10 digits.");
});

const isPaid = (state: Workspace, member: Booking["members"][number]) =>
  Boolean(member.paymentId && state.payments.some((payment) => payment.id === member.paymentId && !payment.voidReason));

/** Whether a link still does something: not used, not too old, and the fee is still to be paid. */
export function bankRequestOpen(state: Workspace, proof: BookingVerification | undefined, now = Date.now()) {
  const member = proof?.purpose === "bank" && !proof.usedAt && Date.parse(proof.expiresAt) > now &&
    state.bookings?.find(({ id }) => id === proof.bookingId)?.members.find(({ id }) => id === proof.memberId);
  return Boolean(member && !isPaid(state, member));
}

/** What the venue sees about the last link: when it went out and whether it arrived. */
export function bankRequestStatus(state: Workspace, bookingId: string, memberId: string) {
  const proof = state.bookingVerifications?.findLast((item) => item.purpose === "bank" && item.bookingId === bookingId && item.memberId === memberId);
  const mail = bankRequestOpen(state, proof) ? state.bookingMail?.find(({ id }) => id === "bank:" + proof!.id) : undefined;
  return mail && mail.status !== "superseded" ? { status: mail.status, at: mail.sentAt ?? mail.createdAt, error: mail.error } : undefined;
}

/** Emails the musician a new link. An earlier one stops working. */
export function requestBankDetails(state: Workspace, bookingId: string, memberId: string,
  link: { hash: string; url: string }, now = Date.now()) {
  const booking = activeBooking(state, bookingId);
  const member = booking.members.find(({ id }) => id === memberId);
  if (!member?.email) throw Error("This musician has no email address. Add one under Musicians first.");
  if (isPaid(state, member)) throw Error("This fee is already recorded as paid.");
  const earlier = (state.bookingVerifications ??= []).filter((item) => item.purpose === "bank" && item.bookingId === bookingId && item.memberId === memberId);
  const mails = (state.bookingMail ??= []);
  if (mails.some((mail) => mail.kind === "bank" && mail.memberId === memberId && mail.bookingId === bookingId && now - Date.parse(mail.createdAt) < 60_000))
    throw Error("Wait one minute before sending the link again.");
  for (const proof of earlier) {
    proof.usedAt ??= new Date(now).toISOString();
    const mail = mails.find(({ id }) => id === "bank:" + proof.id);
    if (mail && mail.status !== "sent") Object.assign(mail, { status: "superseded", body: "" });
  }
  const id = crypto.randomUUID(), at = new Date(now).toISOString();
  state.bookingVerifications.push({ id, bookingId, memberId, purpose: "bank", email: member.email, hash: link.hash,
    expiresAt: new Date(now + days * 86_400_000).toISOString() });
  mails.push({ id: "bank:" + id, bookingId, memberId, kind: "bank", to: member.email, status: "pending", createdAt: at,
    subject: "Add your bank details · " + booking.act + " · " + longDate(booking.date),
    body: `${state.venue.name || "The venue"} is ready to pay you for ${booking.act}, but your bank details are missing.\n\nAdd them here:\n${link.url}\n\nThe link is only for you and works once, for ${days} days.` });
}

/** Saves the account the musician entered, for this fee and for their next bookings. Signed contracts are left as they are. */
export function saveBankDetails(state: Workspace, proof: BookingVerification, input: unknown, now = Date.now()) {
  if (!bankRequestOpen(state, proof, now)) throw Error("This link has been used or has expired. Ask the venue for a new one.");
  const details = bankDetailsSchema.parse(input);
  const member = activeBooking(state, proof.bookingId).members.find(({ id }) => id === proof.memberId)!;
  const musician = state.musicians.find(({ id }) => id === member.musicianId);
  if (!musician || musician.deletedAt || musician.retainedAnonymouslyAt) throw Error("Your details are no longer on file. Write to the venue.");
  member.payout = { ...member.payout, ...details };
  Object.assign(musician, details, { bankUpdatedAt: new Date(now).toISOString() });
  proof.usedAt = new Date(now).toISOString();
}
