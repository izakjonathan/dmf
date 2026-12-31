import type { Booking } from "./bookings.ts";

/* What may change on a booking, for the form and the server alike. Saving a change is in booking-changes.ts. */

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
