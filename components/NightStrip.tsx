"use client";

import { BandPicture } from "./BandPicture";

const noon = (value: string) => new Date(value + "T12:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const long = fmt({ weekday: "long", day: "numeric", month: "long" }), short = fmt({ weekday: "short" });
export const nightName = (date: string) => long.format(noon(date));

type Show = { id: string; date: string; act: string; photo?: string };

/** The nights the strip shows: today and the thirteen after it. */
export const stripDays = (today: string) => Array.from({ length: 14 }, (_, index) => new Date(noon(today).getTime() + index * 86_400_000).toISOString().slice(0, 10));

/** The next two weeks, one button per night. A booked night shows its bands' pictures, a free one a dashed box. */
export function NightStrip({ shows, today, picked, onPick }: { shows: readonly Show[]; today: string; picked: string; onPick: (date: string) => void }) {
  const nights = stripDays(today);
  return (
    <div className="night-strip desk-card" role="group" aria-label="Choose a night">
      {nights.map((date) => {
        const acts = shows.filter((show) => show.date === date);
        return <button key={date} type="button" aria-pressed={date === picked} onClick={() => onPick(date)}
          aria-label={`${date === today ? "Tonight, " : ""}${long.format(noon(date))}: ${acts.length ? acts.map((act) => act.act).join(" and ") : "free"}`}>
          <span>{date === today ? "Tonight" : short.format(noon(date))}</span><b>{Number(date.slice(8))}</b>
          <span className="strip-acts" data-free={!acts.length || undefined}>{acts.slice(0, 3).map((act) => <i key={act.id}><BandPicture booking={act} /></i>)}</span>
        </button>;
      })}
    </div>
  );
}
