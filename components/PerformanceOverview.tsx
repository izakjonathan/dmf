import type { CalendarBooking } from "@/lib/calendar-view";
import { showNameSize } from "./ShowFacts";
import { showTimes } from "@/lib/calendar-view";

const dateHeading = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

export function PerformanceOverview({
  booking,
  titleAs: Heading,
  showTime = true,
}: {
  booking: CalendarBooking;
  titleAs: "h1" | "h2" | "h3";
  showTime?: boolean;
}) {
  const date = new Date(booking.date + "T00:00:00Z");
  const validDate = Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === booking.date;
  return (
    <header className="performance-heading show-poster booking-act-poster">
      {validDate ? <time dateTime={booking.date}>{dateHeading.format(date)}</time>
        : <p className="running-kicker">Date pending</p>}
      <Heading data-booking-heading data-name-size={showNameSize(booking.act)} tabIndex={-1}>{booking.act}</Heading>
      {showTime && <p className="booking-act-time"><PerformanceTime performance={showTimes(booking)} /></p>}
    </header>
  );
}

export function PerformanceTime({ performance }: { performance?: { start?: string; end?: string } }) {
  const { start, end } = performance ?? {};
  return start && end ? <><span><time>{start}</time>–<time>{end}</time></span>{end < start && <small>next day</small>}</>
    : start ? <>From <time>{start}</time></>
    : end ? <>Until <time>{end}</time></> : "Time pending";
}
