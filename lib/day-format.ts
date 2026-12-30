import { isoDatePattern } from "./civil-date.ts";

/*
 * Dates in words, for every page. A date such as 2026-12-26 is a calendar day, not a moment, so it is always read as noon in UTC
 * and never moves a day with the reader's time zone.
 */
export const isDay = (value?: string): value is string => Boolean(value && isoDatePattern.test(value));
export const noon = (day: string) => new Date(day + "T12:00:00Z");
export const dayFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });

/** "Dec" */
export const monthShort = dayFormat({ month: "short" });
/** "December" */
export const monthOnly = dayFormat({ month: "long" });
/** "December 2026" */
export const monthYear = dayFormat({ month: "long", year: "numeric" });
/** "Sat" */
export const weekdayShort = dayFormat({ weekday: "short" });
/** "26 Dec" */
export const dayMonth = dayFormat({ day: "numeric", month: "short" });
/** "26 Dec 2026" */
export const fullDay = dayFormat({ day: "numeric", month: "short", year: "numeric" });
/** "Sat 26 Dec" */
export const shortDay = dayFormat({ weekday: "short", day: "numeric", month: "short" });
/** "Saturday 26 December" */
export const longDay = dayFormat({ weekday: "long", day: "numeric", month: "long" });
/** "Saturday 26 December 2026" */
export const longDayYear = dayFormat({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
