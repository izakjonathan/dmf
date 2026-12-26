import type { Booking, BookingMember } from "./bookings.ts";
import { workbenchGroups } from "./workflow-copy.ts";

type AttendanceMember = Pick<BookingMember, "id" | "attendance" | "paymentId" | "exceptionResolution">;
type AttendanceBooking = Pick<Booking,
  "artistFirst" | "cancelled" | "retentionArchived" | "sourceError" |
  "confirmedAt" | "confirmedBy" | "attendanceNote" | "expectedMembers"
> & { members: readonly AttendanceMember[] };
type WorkbenchBooking = Parameters<typeof workbenchGroups>[0][number] & AttendanceBooking;

// A read-only workbench projection. The booking state and action guards remain
// authoritative for signing, settlement and the existing resolution operation.
export function canResolveMember(booking: AttendanceBooking, member: AttendanceMember) {
  return Boolean(booking.confirmedAt && booking.artistFirst && !booking.cancelled &&
    !booking.retentionArchived && !booking.sourceError && !member.exceptionResolution &&
    !member.paymentId && (member.attendance === "absent" || member.attendance === "issue"));
}

export function attendanceReview(booking: AttendanceBooking) {
  if (!booking.confirmedAt) return null;
  const note = booking.attendanceNote?.trim() || "";
  const registered = booking.members.length;
  const expected = booking.expectedMembers;
  const incomplete = expected > 0 && registered !== expected;
  const needsLineupReview = registered === 0 || incomplete;
  const firstException = booking.members.find((member) => canResolveMember(booking, member));
  const resolved = booking.members.some((member) => Boolean(member.exceptionResolution));
  if (!note && !needsLineupReview && !firstException && !resolved) return null;
  const lineup = registered === 0 ? "No musicians registered" : incomplete
    ? `${registered} of ${expected} ${expected === 1 ? "musician" : "musicians"} registered` : null;
  return {
    note, lineup, firstExceptionId: firstException?.id, resolved,
    title: lineup ?? (firstException ? firstException.attendance === "absent" ? "A musician did not play" : "A problem with the performance" : "Note from the night"),
    needsAttention: Boolean((needsLineupReview || firstException) && !booking.cancelled && !booking.retentionArchived),
  };
}

export function bookingQueueItems<T extends WorkbenchBooking>(bookings: readonly T[]) {
  return workbenchGroups(bookings).map((item) => {
    const attendance = attendanceReview(item.booking);
    // Important even if the contract workflow is still waiting for a complete
    // roster or an independent signature/payment is ready to act on.
    return attendance?.needsAttention ? { ...item, group: "blockers" as const, attendance }
      : { ...item, attendance };
  });
}
