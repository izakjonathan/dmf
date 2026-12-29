import { z } from "zod";
import {
  bookingSlot, bookingGuestId, bookingRegistrationExpired, contactBookingId, reopenBooking, type Booking,
} from "./bookings.ts";
import { artistPerformanceSchema, date, hasOtherPaymentPath, longDate, money, today, type Workspace } from "./model.ts";

const changeDetails = z.object({
  version: z.number().int().positive(),
  by: z.string().trim().min(2).max(300),
  reason: z.string().trim().min(5).max(500),
  notify: z.boolean(),
});
const name = z.string().trim().min(1).max(300).regex(/^[^=]/);
const amendment = changeDetails.extend({
  act: name,
  date,
  dueOn: date,
  fee: z.number().int().positive().max(100000000),
  ticketPrice: z.number().int().nonnegative().max(100000000).optional(),
  contactName: name,
  contactEmail: z.string().trim().email().max(254).toLowerCase().regex(/^[^=]/),
  contactPhone: z.string().trim().max(50).regex(/^[+0-9 ()-]*$/),
  schedule: z.object({
    start: z.string(), end: z.string(),
    expectedStart: z.string(), expectedEnd: z.string(),
  }).optional(),
});
const cancellation = changeDetails.extend({ confirmed: z.literal(true) });

export class BookingChangeError extends Error {}

export function nextPaymentDay(day: string) {
  const next = new Date(day + "T12:00:00Z");
  do { next.setUTCDate(next.getUTCDate() + 1); }
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
  return next.toISOString().slice(0, 10);
}

export function bookingChangeBlocker(booking: Booking) {
  if (booking.cancelled) return "This booking has been cancelled.";
  if (booking.retentionArchived) return "This booking has been archived.";
  if (booking.sourceError) return "Resolve the imported booking discrepancy before changing this record.";
  if (booking.confirmedAt || booking.members.some(member => member.attendance))
    return "Attendance is already recorded. Manage this booking from the attendance and payment workflow.";
  if (booking.members.some(member => member.paymentId))
    return "This booking already has a recorded payment.";
}

function ticketValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+(?:[.,]\d{1,2})?$/.test(value.trim()))
    return Number(value.trim().replace(",", "."));
}

export function bookingTicketPrice(booking: Booking) {
  return ticketValue(booking.operations?.ticketPrice);
}

export function bookingHasTicketSales(booking: Booking) {
  const operations = booking.operations;
  return (operations?.ticketsSold ?? 0) > 0 || (ticketValue(operations?.entranceIncome) ?? 0) > 0;
}

export function changeBooking(
  state: Workspace,
  id: string,
  kind: "amendment" | "cancellation",
  input: unknown,
  bookingUrl: (id: string) => string,
  useDedicatedKey: boolean,
) {
  const booking = state.bookings?.find(entry => entry.id === id);
  if (!booking) throw new BookingChangeError("Choose a current booking.");
  const blocker = bookingChangeBlocker(booking);
  if (blocker) throw new BookingChangeError(blocker);
  const terms = kind === "amendment" ? amendment.parse(input) : undefined;
  const details = terms ?? cancellation.parse(input);
  if (details.version !== booking.version)
    throw new BookingChangeError("The booking changed. Refresh and review the current terms.");
  if (state.payments.some(payment => payment.bookingId === id) || booking.members.some(member =>
    hasOtherPaymentPath(state, { musicianId: member.musicianId, performedOn: booking.date, band: booking.act }, false)))
    throw new BookingChangeError("This booking already has a recorded payment.");

  const previousDate = booking.date;
  const previousAct = booking.act;
  const fields: string[] = [];
  const newTicketPrice = terms?.ticketPrice === undefined ? undefined : terms.ticketPrice / 100;
  const ticketPriceChanged = newTicketPrice !== undefined && newTicketPrice !== bookingTicketPrice(booking);
  if (bookingHasTicketSales(booking) && (!terms || terms.date !== booking.date || ticketPriceChanged))
    throw new BookingChangeError("Ticket sales are already recorded. Reconcile them before changing the date or ticket price, or cancelling.");

  let performance = booking.performance;
  let slot = booking.slot;
  if (terms) {
    if (terms.date !== booking.date && terms.date < today())
      throw new BookingChangeError("Choose today or a future date for a rescheduled performance.");
    if (terms.dueOn < terms.date)
      throw new BookingChangeError("The payment due date must be on or after the performance.");
    if (terms.schedule) {
      const current = bookingSlot(booking);
      if (!current || current.start !== terms.schedule.expectedStart || current.end !== terms.schedule.expectedEnd)
        throw new BookingChangeError("The performance times changed. Refresh and review the current schedule.");
      const times = z.object({ start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) })
        .refine(value => value.start !== value.end).parse(terms.schedule);
      slot = times;
      if (performance) performance = artistPerformanceSchema.parse({ ...performance, ...times });
      if (times.start !== current.start || times.end !== current.end) fields.push("Performance times");
    }
    if (terms.act !== booking.act) fields.push("Act");
    if (terms.date !== booking.date) fields.push("Date");
    if (terms.fee !== booking.fee) fields.push("Fee per musician");
    if (terms.dueOn !== booking.dueOn) fields.push("Payment due date");
    if (terms.contactName !== (booking.contactName ?? "") || terms.contactEmail !== booking.contactEmail ||
        terms.contactPhone !== (booking.contactPhone ?? "")) fields.push("Booking contact");
    if (ticketPriceChanged) fields.push("Ticket price");
    if (!fields.length) throw new BookingChangeError("Change at least one booking detail before saving.");
  }

  reopenBooking(state, id, { reason: details.reason });
  const at = booking.correction!.at;
  booking.sourceVersion = (booking.sourceVersion || 1) + 1;
  booking.guestLinkVersion = booking.sourceVersion;
  if (useDedicatedKey) booking.linkKeyVersion = 2;
  delete booking.inviteSentAt;
  delete booking.reminderAt;
  if (terms) {
    if (terms.contactEmail !== booking.contactEmail) delete booking.contactPrivacyAcknowledgement;
    const { act, date, dueOn, fee, contactName, contactEmail, contactPhone } = terms;
    Object.assign(booking, { act, date, dueOn, fee, contactName, contactEmail, contactPhone, performance, slot, venueFeeAgreed: true });
    if (ticketPriceChanged) booking.operations = { ...booking.operations, ticketPrice: newTicketPrice };
  } else {
    booking.cancelled = true;
  }
  (booking.changes ??= []).push({ kind, at, by: details.by, reason: details.reason, previousDate, date: booking.date, fields });
  for (const proof of state.bookingVerifications ?? []) {
    if (proof.bookingId === id && !proof.usedAt) proof.usedAt = at;
  }
  const outbox = (state.bookingMail ??= []);
  for (const mail of outbox) {
    if (mail.bookingId === id && mail.kind !== "receipt" && mail.status !== "sent") {
      mail.status = "superseded";
      mail.body = "";
      mail.error = undefined;
    }
  }
  // A pencilled booking was never sent to the band, so there is no one to tell.
  if (!details.notify || booking.tentative) return false;

  const contact = booking.contactEmail.trim().toLowerCase();
  const recipients = new Set([contact, ...booking.members.map(member => member.email.trim().toLowerCase())]);
  recipients.delete("");
  const open = Boolean(terms && !bookingRegistrationExpired(booking));
  for (const to of recipients) {
    const previous = previousDate === booking.date && previousAct === booking.act
      ? "" : `\nPreviously booked as ${previousAct} on ${longDate(previousDate)}.`;
    const shown = bookingSlot(booking);
    const time = shown ? ` at ${shown.start}–${shown.end}` : "";
    const summary = terms
      ? `${booking.act} is booked for ${longDate(booking.date)}${time}.${previous}\nAgreed fee per musician: ${money(booking.fee)}.\nPayment due: ${longDate(booking.dueOn)}.`
      : `The booking for ${booking.act} on ${longDate(booking.date)} has been cancelled.`;
    const shared = open ? "\n\nView the updated booking and musician registration:\n" + bookingUrl(bookingGuestId(booking)) : "";
    const privateContact = open && to === contact
      ? "\n\nPrivate link for the booking contact:\n" + bookingUrl(contactBookingId(booking)) : "";
    outbox.push({
      id: `${kind}:${crypto.randomUUID()}`, bookingId: id, sourceVersion: booking.sourceVersion,
      to, kind, status: "pending", createdAt: at,
      subject: `${terms ? "Booking updated" : "Booking cancelled"} · ${booking.act} · ${longDate(booking.date)}`,
      body: summary + shared + privateContact,
    });
  }
  return recipients.size > 0;
}
