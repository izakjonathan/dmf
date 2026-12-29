import type { ReactNode } from "react";
import { showTimes } from "@/lib/calendar-view";
import { BandPicture } from "./BandPicture";
import type { CalmStatus } from "./CalmBookings";

/*
 * The parts of a show in a list. Every list of shows is made of these, so a show looks and reads the same on every page:
 * the date, the band's picture, the name with the day and the hours, and its status.
 */

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const noon = (value: string) => new Date(value + "T12:00:00Z");
const month = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
/** Half a year or more away: the day and month alone could mean another year. */
const farAway = (date: string, today: string) => Math.abs(noon(date).getTime() - noon(today).getTime()) > 180 * 86_400_000;

type Hours = { start?: string; end?: string };

export function StatusMark({ kind }: { kind: CalmStatus }) {
  return <span className="calm-shape" data-kind={kind} aria-hidden="true" />;
}

/** The day and the month. Tonight is dark and says so. Without `today` it is only a date, such as when a fee was paid. */
export function RowDate({ date, today }: { date: string; today?: string }) {
  return <span className="row-date" data-today={date === today || undefined}>
    <b>{isDay(date) ? Number(date.slice(8)) : "?"}</b>
    <small>{!isDay(date) ? "No date" : date === today ? "Tonight" : month.format(noon(date))}</small>
  </span>;
}

export function RowPicture({ booking }: { booking: Parameters<typeof BandPicture>[0]["booking"] }) {
  return <span className="row-picture"><BandPicture booking={booking} /></span>;
}

/** "Thu, 20:00 to 22:00". Tonight leaves out the weekday. */
export function showWhen(date: string, hours: Hours | undefined, today: string) {
  return [isDay(date) && date !== today && weekday.format(noon(date)) + (farAway(date, today) ? " " + date.slice(0, 4) : ""),
    hours?.start ? hours.end ? `${hours.start} to ${hours.end}` : hours.start : "time to be agreed"].filter(Boolean).join(", ")
    .replace(/^t/, "T");
}

export function RowWhat({ name, date, hours, today }: { name: string; date: string; hours?: Hours; today: string }) {
  return <span className="row-what"><strong>{name}</strong><small>{showWhen(date, hours, today)}</small></span>;
}

export function RowStatus({ kind, children }: { kind: CalmStatus; children: ReactNode }) {
  return <span className="desk-pill" data-kind={kind}><StatusMark kind={kind} />{children}</span>;
}

/** A whole show: everything but the button or link around it. `end` replaces the picture, for a list that counts something. */
export function ShowRow({ booking, status: { kind, text }, today, end }: {
  booking: { id: string; act: string; date: string } & Parameters<typeof showTimes>[0] & Parameters<typeof RowPicture>[0]["booking"];
  status: { kind: CalmStatus; text: string };
  today: string;
  end?: ReactNode;
}) {
  return <>
    <RowDate date={booking.date} today={today} />
    {end ? null : <RowPicture booking={booking} />}
    <RowWhat name={booking.act} date={booking.date} hours={showTimes(booking)} today={today} />
    <RowStatus kind={kind}>{text}</RowStatus>
    {end}
  </>;
}
