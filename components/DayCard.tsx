import type { ReactNode } from "react";
import type { calendarDays } from "@/lib/calendar-view";

const month = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

export function DayCardContent({
  date, title, meta, pending, due, link, aside,
}: {
  date: string;
  title: ReactNode;
  meta?: ReactNode;
  pending?: boolean;
  due?: boolean;
  link?: boolean;
  aside?: ReactNode;
}) {
  const value = new Date(date + "T00:00:00Z");
  const valid = date && Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
  return (
    <>
      {valid && <time className="calendar-date-stamp" dateTime={date}
        aria-label={(due ? "Due " : "") + value.getUTCDate() + " " + month.format(value) + " " + value.getUTCFullYear()}>
        <b>{String(value.getUTCDate()).padStart(2, "0")}</b>
        <span>{due && "Due "}{month.format(value)}</span>
      </time>}
      <span className="calendar-day-copy">
        <span className="calendar-day-name">{title}</span>
        {meta && <span className="calendar-day-meta">{meta}</span>}
      </span>
      {pending && <span className="calendar-date-pending">Times pending</span>}
      {aside}
      <span className="calendar-disclosure" aria-hidden="true">
        <span className={"calendar-chevron" + (link ? " day-card-forward" : "")} />
      </span>
    </>
  );
}

export function ScheduledDayContent({
  day, today,
}: {
  day: ReturnType<typeof calendarDays>[number];
  today: string;
}) {
  const value = day.date ? new Date(day.date + "T00:00:00Z") : null;
  const window = day.activeCount > 0 && day.start
    ? day.end ? day.start + "–" + day.end + (day.overnight ? " (next day)" : "") : "From " + day.start
    : "";
  return (
    <DayCardContent date={day.date} pending={day.partlyScheduled}
      title={<>
        {value ? weekday.format(value) : "Unscheduled"}
        {value && value.getUTCFullYear() !== Number(today.slice(0, 4)) && <> {value.getUTCFullYear()}</>}
        {" · "}{day.activeCount} {day.activeCount === 1 ? "act" : "acts"}
      </>}
      meta={(window || day.cancelledCount > 0 || day.tentativeCount > 0) ? <>
        {window}
        {day.tentativeCount > 0 && <>{window && " · "}{day.tentativeCount} not confirmed</>}
        {day.cancelledCount > 0 && <>{(window || day.tentativeCount > 0) && " · "}{day.cancelledCount} cancelled</>}
      </> : undefined} />
  );
}
