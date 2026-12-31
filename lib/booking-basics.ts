import { today } from "./basics.ts";
import type { Booking, BookingMember } from "./bookings.ts";
import { performanceStarted, type showTimes, type VenueClock } from "./calendar-view.ts";

/* What the screens need to know about a booking. Apart from bookings.ts for the same reason as basics.ts. */

/** The agreed show times: the band's schedule once submitted, otherwise the venue's slot. */
export function bookingSlot(booking: Pick<Booking, "slot" | "performance">) {
  const source = booking.slot ?? booking.performance;
  return source ? { start: source.start, end: source.end } : undefined;
}

export function signingDeadline(performanceDate: string, deferred = false) {
  if (performanceDate > today() && !deferred) return performanceDate;
  const next = new Date([performanceDate, today()].sort().at(-1) + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 7);
  return next.toISOString().slice(0, 10);
}

type DateAttendanceAct = Pick<Booking,
  "date" | "cancelled" | "tentative" | "retentionArchived" | "confirmedAt" | "sourceError" |
  "expectedMembers" | "artistFirst" | "companyFirst" | "approvedVersion" | "version"
> & Parameters<typeof showTimes>[0] & {
  members: readonly Pick<BookingMember, "paymentId" | "exceptionResolution">[];
};

export function dateAttendancePlan<T extends DateAttendanceAct>(bookings: readonly T[], day: string, now: VenueClock) {
  const active = bookings.filter((booking) => booking.date === day && !booking.cancelled && !booking.tentative && !booking.retentionArchived);
  const acts = active.filter((booking) => !booking.confirmedAt);
  const available = Boolean(day && day <= now.date && active.length > 1 && acts.length > 0 &&
    acts.every((booking) => performanceStarted(booking, now) && !booking.sourceError && booking.expectedMembers > 0 &&
      booking.members.length === booking.expectedMembers &&
      !booking.members.some((member) => member.paymentId || member.exceptionResolution) &&
      !(booking.artistFirst && !booking.companyFirst && booking.approvedVersion === booking.version)));
  return { acts, available };
}
