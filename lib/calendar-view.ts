import type { WorkspaceView } from "./workspace-view.ts";

export type CalendarBooking = WorkspaceView["bookings"][number];

// The read-only shape shared by venue and date-scoped staff calendars.
export type CalendarCard = Pick<CalendarBooking,
  "id" | "date" | "act" | "expectedMembers" | "confirmedAt" | "confirmedBy" | "cancelled" | "retentionArchived"
> & {
  members: { name: string }[];
  performance?: Pick<NonNullable<CalendarBooking["performance"]>,
    "start" | "end" | "getIn" | "soundcheckTime" | "genre" | "requests" | "technicalNotes"
  > & { soundcheck?: "Yes" | "No" | null; sets?: number | null; minutesPerSet?: number | null };
  promotion?: { bio: string };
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

const validDate = (date: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
};

export function calendarDays<B extends CalendarCard>(bookings: readonly B[], today: string, { includeArchived = false } = {}) {
  const dates = new Map<string, B[]>();
  for (const booking of bookings) {
    if (booking.retentionArchived && !includeArchived) continue;
    const date = validDate(booking.date) ? booking.date : "";
    const acts = dates.get(date);
    if (acts) acts.push(booking);
    else dates.set(date, [booking]);
  }
  return [...dates].map(([date, acts]) => {
    acts.sort((a, b) =>
      (toMinutes(a.performance?.start) ?? 1440) - (toMinutes(b.performance?.start) ?? 1440)
      || a.act.localeCompare(b.act));
    const scheduled = acts.filter((act) => !act.cancelled);
    const starts: number[] = [];
    const ends: number[] = [];
    let partlyScheduled = false;
    for (const act of scheduled) {
      const start = toMinutes(act.performance?.start);
      const end = toMinutes(act.performance?.end);
      if (start !== null) starts.push(start);
      if (end !== null && start !== null)
        ends.push(end < start ? end + 1440 : end);
      if (start === null || end === null) partlyScheduled = true;
    }
    const latestEnd = ends.length ? Math.max(...ends) : null;
    return {
      date, acts, activeCount: scheduled.length, cancelledCount: acts.length - scheduled.length,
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

const venueClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Copenhagen",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function calendarClock(now = new Date()) {
  const values = Object.fromEntries(venueClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${values.year}-${values.month}-${values.day}`, time: `${values.hour}:${values.minute}` };
}

/** Next scheduled start, not a guess about whether the act is on stage. */
export function calendarNextSet(days: ReturnType<typeof calendarDays>, date: string, time: string) {
  for (const day of days) {
    if (!day.date || day.date < date) continue;
    for (const act of day.acts) {
      const start = act.performance?.start;
      if (act.cancelled || !start || toMinutes(start) === null || (day.date === date && start < time)) continue;
      return { id: act.id, act: act.act, date: day.date, start };
    }
  }
  return null;
}

export function calendarSpotlight(acts: readonly CalendarCard[], time: string) {
  const active = acts.filter((act) => !act.cancelled);
  const now = toMinutes(time) ?? 0;
  let running: CalendarCard | undefined;
  let latest: CalendarCard | undefined;
  for (const act of active) {
    const start = toMinutes(act.performance?.start);
    const end = toMinutes(act.performance?.end);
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

export function calendarMemberAttendanceLocked(
  booking: CalendarBooking,
  member: CalendarBooking["members"][number],
) {
  return Boolean(member.paymentId || member.exceptionResolution || (booking.companyFirst && member.signed));
}

export function calendarAttendance(booking: CalendarBooking, today: string) {
  const reason = booking.cancelled
    ? "This act was cancelled."
    : booking.retentionArchived || booking.sourceError || !validDate(booking.date)
      ? "Booking details need review before attendance can be recorded."
      : booking.date > today
        ? "Available on the performance date."
        : booking.members.length > 0 && booking.members.every((member) => member.paymentId)
          ? "Attendance is locked after payment."
          : booking.artistFirst && !booking.companyFirst && booking.approvedVersion === booking.version
            ? "Attendance is locked after the venue signs."
            : booking.members.length > 0 && booking.members.every((member) => calendarMemberAttendanceLocked(booking, member))
              ? "Attendance is locked for all musicians on this act."
              : "";
  return { reason, canConfirmAsAgreed: !reason && !booking.confirmedAt && (booking.workflow.action === "confirm" || Boolean(booking.companyFirst && booking.workflow.action === "sign")) };
}
