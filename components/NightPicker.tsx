"use client";

import { useState, type KeyboardEvent } from "react";
import { nightOrder, showTimes } from "@/lib/calendar-view";
import { monthCells } from "@/lib/month";
import type { View } from "./BookingParts";

const monthTitle = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const noon = (value: string) => new Date(value + "T12:00:00Z");

/** A month that shows which nights already have a show. A taken night can still be chosen: a night often has more than one act. */
export function NightPicker({ value, today, bookings, onPick }: { value: string; today: string; bookings: View[]; onPick: (date: string) => void }) {
  const chosen = /^20\d\d-\d\d-\d\d$/.test(value) ? value : "";
  const [turned, setTurned] = useState({ from: chosen, month: (chosen || today).slice(0, 7) });
  // A date typed in the field brings its month along.
  const month = turned.from === chosen ? turned.month : (chosen || turned.month).slice(0, 7);
  const cells = monthCells(month);
  const actsOn = (date: string) => bookings.filter((booking) => booking.date === date && !booking.cancelled && !booking.retentionArchived)
    .sort((a, b) => nightOrder(a).localeCompare(nightOrder(b)));
  const stateOf = (acts: View[]) => !acts.length ? undefined : acts.some((act) => !act.tentative) ? "booked" : "pencil";
  const free = cells.filter((cell) => cell.inMonth && cell.iso >= today);
  const start = free.find((cell) => cell.iso === chosen) ?? free[0];
  const turn = (step: number) => {
    const next = noon(month + "-01");
    next.setUTCMonth(next.getUTCMonth() + step);
    setTurned({ from: chosen, month: next.toISOString().slice(0, 7) });
  };
  function moveByKey(event: KeyboardEvent<HTMLElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    const days = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button"));
    const next = days[days.indexOf(event.target as HTMLElement) + step];
    event.preventDefault();
    next?.focus();
  }
  const acts = chosen ? actsOn(chosen) : [];
  const arrow = (way: string) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={way} /></svg>;

  return (
    <div className="night-picker" role="group" aria-label="Nights with shows">
      {acts.length > 0 ? <p className="night-taken" role="status"><strong>Already that night:</strong> {acts.map((act) => {
        const times = showTimes(act);
        return act.act + (times ? ` ${times.start} to ${times.end}` : "") + (act.tentative ? " (not confirmed)" : "");
      }).join(", ")}</p>
        : <ul className="night-key" aria-label="What the marks mean"><li><i data-state="booked" aria-hidden="true" />Booked</li><li><i data-state="pencil" aria-hidden="true" />Not confirmed</li></ul>}
      <header>
        <button type="button" aria-label="Previous month" disabled={month <= today.slice(0, 7)} onClick={() => turn(-1)}>{arrow("m15 6-6 6 6 6")}</button>
        <p aria-live="polite">{monthTitle.format(noon(month + "-01"))}</p>
        <button type="button" aria-label="Next month" onClick={() => turn(1)}>{arrow("m9 6 6 6-6 6")}</button>
      </header>
      <div className="night-names" aria-hidden="true">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name}>{name}</span>)}</div>
      <div className="night-days" onKeyDown={moveByKey}>
        {cells.map((cell) => {
          if (!cell.inMonth) return <i key={cell.iso} aria-hidden="true" />;
          if (cell.iso < today) return <i key={cell.iso} aria-hidden="true">{cell.n}</i>;
          const taken = actsOn(cell.iso);
          return <button key={cell.iso} type="button" data-state={stateOf(taken)} data-today={cell.iso === today || undefined}
            aria-pressed={cell.iso === chosen} tabIndex={cell === start ? 0 : -1} onClick={() => onPick(cell.iso)}
            aria-label={`${longDay.format(noon(cell.iso))}: ${taken.map((act) => act.act + (act.tentative ? ", not confirmed" : "")).join("; ") || "free"}`}>{cell.n}</button>;
        })}
      </div>
    </div>
  );
}
