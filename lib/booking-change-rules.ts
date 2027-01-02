import type { Booking } from "./bookings.ts";

/* What may change on a booking, for the form and the server alike. Saving a change is in booking-changes.ts. */

/** The first working day after a show, which the contract promises as the payment date. */
export function nextPaymentDay(day: string) {
  const next = new Date(day + "T12:00:00Z");
  do { next.setUTCDate(next.getUTCDate() + 1); }
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6 || isDanishHoliday(next));
  return next.toISOString().slice(0, 10);
}

/** New Year's Day, Christmas, and the days that follow Easter: Maundy Thursday, Good Friday, Easter, Ascension and Whitsun. */
function isDanishHoliday(date: Date) {
  if (["01-01", "12-25", "12-26"].includes(date.toISOString().slice(5, 10))) return true;
  return [-3, -2, 0, 1, 39, 49, 50].includes(Math.round((date.getTime() - easterSunday(date.getUTCFullYear())) / 86_400_000));
}

/** Noon on Easter Sunday in the Gregorian calendar (the Meeus/Jones/Butcher method). */
function easterSunday(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1, 12);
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
