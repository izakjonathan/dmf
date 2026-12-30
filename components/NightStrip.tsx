"use client";

const noon = (value: string) => new Date(value + "T12:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const long = fmt({ weekday: "long", day: "numeric", month: "long" }), short = fmt({ weekday: "short" }), month = fmt({ month: "short" });
export const nightName = (date: string) => long.format(noon(date));

type Show = { id: string; date: string; act: string };

/** The nights the strip shows: today and the thirteen after it. */
export const stripDays = (today: string) => Array.from({ length: 14 }, (_, index) => new Date(noon(today).getTime() + index * 86_400_000).toISOString().slice(0, 10));

/**
 * The next two weeks, one button per night. On a computer they stand on one line and a booked night says how many acts play.
 * On a phone they are two whole weeks under each other, like a calendar: the weekday once on top, a dot for each act.
 */
export function NightStrip({ shows, today, picked, onPick }: { shows: readonly Show[]; today: string; picked: string; onPick: (date: string) => void }) {
  const nights = stripDays(today);
  return (
    <div className="night-strip desk-card" role="group" aria-label="Choose a night">
      {nights.slice(0, 7).map((date) => <span key={"day-" + date} className="strip-day" aria-hidden="true">{short.format(noon(date))}</span>)}
      {nights.map((date) => {
        const acts = shows.filter((show) => show.date === date);
        return <button key={date} type="button" data-today={date === today || undefined} aria-pressed={date === picked} onClick={() => onPick(date)}
          aria-label={`${date === today ? "Tonight, " : ""}${long.format(noon(date))}: ${acts.length ? acts.map((act) => act.act).join(" and ") : "free"}`}>
          <span>{date === today ? "Tonight" : short.format(noon(date))}</span><b>{Number(date.slice(8))}{date.endsWith("-01") && <small> {month.format(noon(date))}</small>}</b>
          {acts.length > 0 && <span className="strip-acts">{acts.length} {acts.length === 1 ? "act" : "acts"}</span>}
          {acts.length > 0 && <span className="strip-dots">{acts.slice(0, 3).map((act) => <i key={act.id} />)}</span>}
        </button>;
      })}
    </div>
  );
}
