import type { CalendarCard } from "@/lib/calendar-view";

type Show = Pick<CalendarCard, "performance" | "members" | "expectedMembers" | "promotion" | "cancelled" | "confirmedAt" | "confirmedBy">;

export function showNameSize(act: string) {
  return act.length > 30 ? "long" : act.length > 12 ? "medium" : undefined;
}


export function ShowFacts({ booking, attendanceLabel }: { booking: Show; attendanceLabel?: string }) {
  const names = booking.members.map(({ name }) => name).filter(Boolean);
  return (
    <dl className="show-facts">
      <div><dt>Lineup</dt><dd>
        {booking.expectedMembers
          ? `${booking.expectedMembers} ${booking.expectedMembers === 1 ? "musician" : "musicians"}`
          : "Count pending"}
        {names.length > 0 && <small>{names.join(", ")}</small>}
      </dd></div>
      <div><dt>Genre</dt><dd>{booking.performance?.genre?.trim() || "Not set"}</dd></div>
      <div><dt>About</dt><dd className="show-about">{booking.promotion?.bio?.trim() || "Not provided"}</dd></div>
      <div><dt>Attendance</dt><dd>
        {attendanceLabel ?? (booking.cancelled ? "Cancelled" : booking.confirmedAt ? "Performance recorded" : "Not recorded")}
        {!booking.cancelled && booking.confirmedAt && booking.confirmedBy && <small>{booking.confirmedBy}</small>}
      </dd></div>
    </dl>
  );
}
