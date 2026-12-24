import { copenhagenDateTime, isIsoDate } from "./civil-date.ts";
import type { WorkspaceView } from "./workspace-view.ts";

export type CalendarBooking = WorkspaceView["bookings"][number];

// The read-only shape shared by venue and date-scoped staff calendars.
/** Show times: the band's schedule once submitted, otherwise the venue's slot. */
export function showTimes(booking: { performance?: { start: string; end: string }; slot?: { start: string; end: string } }) {
  return booking.performance ?? booking.slot;
}

export type VenueClock = ReturnType<typeof copenhagenDateTime>;
type Timed = { date: string } & Parameters<typeof showTimes>[0];

/** When the show starts, in venue time. A night runs until 6, so a start after midnight falls on the next date. */
function startsAt(booking: Timed) {
  const time = showTimes(booking)?.start ?? "";
  if (time >= "06:00" || !time || !isIsoDate(booking.date)) return { date: booking.date, time };
  const next = new Date(booking.date + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 1);
  return { date: next.toISOString().slice(0, 10), time };
}

/** Attendance can be recorded from the moment the show starts. Without a start time, the whole date counts. */
export function performanceStarted(booking: Timed, now: VenueClock) {
  const start = startsAt(booking);
  return start.date < now.date || (start.date === now.date && start.time <= now.time);
}

/** The next start later today, when attendance opens for another act. Empty when there is none. */
export function nextStartToday(bookings: readonly Timed[], now: VenueClock) {
  return bookings.map(startsAt).filter(({ date, time }) => date === now.date && time > now.time)
    .map(({ time }) => time).sort()[0] ?? "";
}

/**
 * A night runs past midnight: until 6 in the morning, last night stays in front while something is left to confirm.
 * `kept` is the night already on screen. It stays there when its last act is confirmed, so that a mistake can be
 * corrected and the tickets entered where the act was.
 */
export function lastNight<D extends { date: string; acts: readonly Pick<CalendarCard, "cancelled" | "tentative" | "confirmedAt">[] }>(
  days: readonly D[], now: VenueClock, kept?: string) {
  if (now.time >= "06:00") return undefined;
  const before = new Date(now.date + "T12:00:00Z");
  before.setUTCDate(before.getUTCDate() - 1);
  const date = before.toISOString().slice(0, 10);
  return days.find((day) => day.date === date &&
    day.acts.some((act) => !act.cancelled && !act.tentative && (day.date === kept || !act.confirmedAt)));
}

/** Sorts the acts of one night. An act after midnight starts "earlier" on the clock but plays last. */
export function nightOrder(booking: Parameters<typeof showTimes>[0]) {
  const start = showTimes(booking)?.start;
  return !start ? "3" : (start < "12:00" ? "2" : "1") + start;
}

export type CalendarCard = Pick<CalendarBooking,
  "id" | "date" | "act" | "expectedMembers" | "confirmedAt" | "confirmedBy" | "cancelled" | "retentionArchived" | "tentative"
> & {
  members: { name: string }[];
  performance?: Pick<NonNullable<CalendarBooking["performance"]>,
    "start" | "end" | "genre" | "requests" | "technicalNotes"
  > & { sets?: number | null; minutesPerSet?: number | null };
  promotion?: { bio: string };
  slot?: { start: string; end: string };
};

export type CalendarAction = {
  reason: string;
  title: string;
  status?: { label: string; action?: string };
  attendanceLabel?: string;
};

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMinutes = (time?: string) =>
  time && clock.test(time)
    ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
    : null;
const displayTime = (minutes: number) =>
  String(Math.floor((minutes % 1440) / 60)).padStart(2, "0") + ":" +
  String(minutes % 60).padStart(2, "0");

export function calendarDays<B extends CalendarCard>(bookings: readonly B[], today: string, { includeArchived = false } = {}) {
  const dates = new Map<string, B[]>();
  for (const booking of bookings) {
    if (booking.retentionArchived && !includeArchived) continue;
    const date = isIsoDate(booking.date) ? booking.date : "";
    const acts = dates.get(date);
    if (acts) acts.push(booking);
    else dates.set(date, [booking]);
  }
  return [...dates].map(([date, acts]) => {
    acts.sort((a, b) =>
      (toMinutes(showTimes(a)?.start) ?? 1440) - (toMinutes(showTimes(b)?.start) ?? 1440)
      || a.act.localeCompare(b.act));
    // Pencilled (not confirmed) acts are shown on the day but are not part of the night's running order.
    const scheduled = acts.filter((act) => !act.cancelled && !act.tentative);
    const tentativeCount = acts.filter((act) => !act.cancelled && act.tentative).length;
    const starts: number[] = [];
    const ends: number[] = [];
    let partlyScheduled = false;
    for (const act of scheduled) {
      const start = toMinutes(showTimes(act)?.start);
      const end = toMinutes(showTimes(act)?.end);
      if (start !== null) starts.push(start);
      if (end !== null && start !== null)
        ends.push(end < start ? end + 1440 : end);
      if (start === null || end === null) partlyScheduled = true;
    }
    const latestEnd = ends.length ? Math.max(...ends) : null;
    return {
      date, acts, activeCount: scheduled.length, tentativeCount,
      cancelledCount: acts.length - scheduled.length - tentativeCount,
      start: starts.length ? displayTime(Math.min(...starts)) : "",
      end: latestEnd === null ? "" : displayTime(latestEnd),
      overnight: latestEnd !== null && latestEnd >= 1440,
      partlyScheduled,
    };
  }).sort((a, b) => {
    const group = (date: string) => !date ? 2 : date >= today ? 0 : 1;
    return group(a.date) - group(b.date)
      || (group(a.date) === 1 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
  });
}

export const calendarClock = copenhagenDateTime;

/** Next scheduled start, not a guess about whether the act is on stage. */
export function calendarNextSet(days: ReturnType<typeof calendarDays>, date: string, time: string) {
  for (const day of days) {
    if (!day.date || day.date < date) continue;
    for (const act of day.acts) {
      const start = showTimes(act)?.start;
      if (act.cancelled || act.tentative || !start || toMinutes(start) === null || (day.date === date && start < time)) continue;
      return { id: act.id, act: act.act, date: day.date, start };
    }
  }
  return null;
}

export function calendarSpotlight(acts: readonly CalendarCard[], time: string) {
  const active = acts.filter((act) => !act.cancelled && !act.tentative);
  const now = toMinutes(time) ?? 0;
  let running: CalendarCard | undefined;
  let latest: CalendarCard | undefined;
  for (const act of active) {
    const start = toMinutes(showTimes(act)?.start);
    const end = toMinutes(showTimes(act)?.end);
    if (start === null) continue;
    if (start <= now) latest = act;
    if (start <= now && end !== null && now < (end < start ? end + 1440 : end)) running = act;
    if (start > now) {
      if (running) break;
      const minutes = start - now;
      const duration = minutes < 60 ? `${minutes} min`
        : `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`;
      return { id: act.id, label: `Starts in ${duration}` };
    }
  }
  if (running) return { id: running.id, label: "Scheduled now" };
  const act = latest || active[0];
  return act ? { id: act.id, label: "Today’s running order" } : null;
}

export function calendarMemberAttendanceLocked(member: CalendarBooking["members"][number]) {
  // A mistake can be corrected until the fee is paid or the exception is resolved.
  return Boolean(member.paymentId || member.exceptionResolution);
}

export function calendarAttendance(booking: CalendarBooking, now: VenueClock) {
  const reason = booking.cancelled
    ? "This act was cancelled."
    : booking.tentative
    ? "This booking isn’t confirmed."
    : booking.retentionArchived || booking.sourceError || !isIsoDate(booking.date)
      ? "Booking details need review before attendance can be recorded."
      : booking.date > now.date
        ? "Available on the performance date."
        : !booking.confirmedAt && !performanceStarted(booking, now)
        ? `Attendance opens when the show starts, at ${showTimes(booking)?.start}.`
        : booking.members.length > 0 && booking.members.every((member) => member.paymentId)
          ? "Attendance is locked after payment."
          : booking.artistFirst && !booking.companyFirst && booking.approvedVersion === booking.version
            ? "Attendance is locked after the venue signs."
            : booking.members.length > 0 && booking.members.every((member) => calendarMemberAttendanceLocked(member))
              ? "Attendance is locked for all musicians on this act."
              : "";
  return { reason, canConfirmAsAgreed: !reason && !booking.confirmedAt && (booking.workflow.action === "confirm" || Boolean(booking.companyFirst && booking.workflow.action === "sign")) };
}
