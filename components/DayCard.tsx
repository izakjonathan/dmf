import type { ReactNode } from "react";

const month = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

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

