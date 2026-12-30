import type { ReactNode } from "react";
import { monthShort } from "@/lib/day-format";


export function DayCardContent({
  date, title, meta, aside,
}: {
  date: string;
  title: ReactNode;
  meta?: ReactNode;
  aside?: ReactNode;
}) {
  const value = new Date(date + "T00:00:00Z");
  const valid = date && Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
  return (
    <>
      {valid && <time className="calendar-date-stamp" dateTime={date}
        aria-label={value.getUTCDate() + " " + monthShort.format(value) + " " + value.getUTCFullYear()}>
        <b>{value.getUTCDate()}</b>
        <span>{monthShort.format(value)}</span>
      </time>}
      <span className="calendar-day-copy">
        <span className="calendar-day-name">{title}</span>
        {meta && <span className="calendar-day-meta">{meta}</span>}
      </span>
      {aside}
      <span className="calendar-disclosure" aria-hidden="true">
        <span className="calendar-chevron" />
      </span>
    </>
  );
}

