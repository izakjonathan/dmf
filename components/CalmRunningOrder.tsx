"use client";

import { useState } from "react";
import { calendarAttendance, showTimes, type CalendarBooking, type calendarDays } from "@/lib/calendar-view";
import { dateAttendancePlan } from "@/lib/bookings";
import { bookingDestination } from "@/lib/workflow-copy";
import { useWorkspaceHref } from "./WorkspaceSurface";

type Day = ReturnType<typeof calendarDays<CalendarBooking>>[number];
const ranges = [["upcoming", "Upcoming"], ["past", "Past shows"], ["undated", "Date pending"]] as const;
type Range = (typeof ranges)[number][0];

const at = (day: string) => new Date(day + "T12:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const longDay = fmt({ weekday: "long", day: "numeric", month: "long" });
const weekdayShort = fmt({ weekday: "short" });
const monthShort = fmt({ month: "short" });
const plural = (count: number, word: string) => count + " " + word + (count === 1 ? "" : "s");

/**
 * The running order in the new layout: a strip of show dates, then the chosen night as a timeline of acts.
 * Confirming a performance or a whole night hands back to the calendar, which owns the confirmation dialogs.
 */
export default function CalmRunningOrder({ days, today, targetDay, onBack, onConfirm, onConfirmDate }: {
  days: Day[];
  today: string;
  targetDay?: Day;
  onBack?: () => void;
  onConfirm: (booking: CalendarBooking, button: HTMLButtonElement) => void;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
}) {
  const href = useWorkspaceHref();
  const rangeOf = (day: Day): Range => !day.date ? "undated" : day.date < today ? "past" : "upcoming";
  const [rangeChoice, setRange] = useState<Range>();
  const [dayChoice, setDay] = useState<string>();
  const first = targetDay ?? days.find((day) => rangeOf(day) === "upcoming") ?? days[0];
  const range = rangeChoice ?? (first ? rangeOf(first) : "upcoming");
  const visible = days.filter((day) => rangeOf(day) === range);
  const ordered = range === "past" ? [...visible].reverse() : visible;
  const selected = visible.find((day) => day.date === (dayChoice ?? targetDay?.date)) ?? ordered[0];
  const plan = selected && dateAttendancePlan(selected.acts, selected.date, today);

  return (
    <section className="calm-page calm-run" aria-labelledby="calm-run-title">
      <aside className="folio-run-rail"><header className="calm-head">
        <div>
          <h1 id="calm-run-title">Running order</h1>
          <p>Who plays when, and confirming who played. Times are Copenhagen time.</p>
        </div>
        {onBack && <div className="calm-head-actions">
          <button type="button" className="focus-all" onClick={onBack}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
            Month
          </button>
        </div>}
      </header>

      <div className="control-subtabs" role="group" aria-label="Show dates">
        {ranges.map(([id, label]) => <button key={id} type="button" aria-pressed={range === id}
          onClick={() => { setRange(id); setDay(undefined); }}>{label}<span className="board-count">{days.filter((day) => rangeOf(day) === id).length}</span></button>)}
      </div>

      {ordered.length > 0 && <div className="run-strip" role="group" aria-label="Choose a night">
          {ordered.map((day) => {
            const recorded = day.acts.filter((act) => !act.cancelled && act.confirmedAt).length;
            const done = Boolean(day.date) && day.activeCount > 0 && recorded === day.activeCount;
            return <button key={day.date || "undated"} type="button" className="run-date" aria-pressed={selected?.date === day.date}
              aria-controls="calm-night" data-today={day.date === today || undefined} data-done={done || undefined}
              onClick={() => setDay(day.date)}>
              <small>{!day.date ? "Date" : day.date === today ? "Tonight" : weekdayShort.format(at(day.date))}</small>
              <b>{day.date ? Number(day.date.slice(8)) : "—"}</b>
              <small>{day.date ? monthShort.format(at(day.date)) : "pending"}</small>
              <span className="run-date-acts">{plural(day.activeCount, "act")}</span>
            </button>;
          })}
        </div>}
      </aside>
      {selected ? <Night day={selected} today={today} href={href} plan={plan} onConfirm={onConfirm} onConfirmDate={onConfirmDate} /> : <div className="calm-empty"><p>No shows in this range.</p></div>}
    </section>
  );
}

function Night({ day, today, href, plan, onConfirm, onConfirmDate }: {
  day: Day;
  today: string;
  href: (target: string) => string;
  plan: { available: boolean; acts: CalendarBooking[] } | undefined;
  onConfirm: (booking: CalendarBooking, button: HTMLButtonElement) => void;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
}) {
  const counted = day.acts.filter((act) => !act.cancelled && !act.tentative);
  const recorded = counted.filter((act) => act.confirmedAt).length;
  const showMeter = Boolean(day.date) && day.date <= today && counted.length > 0;
  const title = !day.date ? "Date pending" : day.date === today ? "Tonight" : longDay.format(at(day.date));
  const when = !day.date ? "Set a date on the booking first."
    : [day.date === today ? longDay.format(at(day.date)) : "",
      day.start ? (day.end ? `${day.start} to ${day.end}${day.overnight ? " (next day)" : ""}` : `from ${day.start}`) : "times pending",
      plural(day.activeCount, "act")].filter(Boolean).join(" · ");

  return (
    <article id="calm-night" className="run-night" aria-labelledby="calm-night-title" aria-live="polite">
      <header className="run-night-head">
        <div>
          <h2 id="calm-night-title">{title}</h2>
          <p>{when}{day.partlyScheduled && ", some times pending"}</p>
        </div>
        {plan?.available && <button type="button" className="calm-primary" onClick={(event) => onConfirmDate(day.date, plan.acts, event.currentTarget)}>
          Confirm the night</button>}
      </header>

      {showMeter && <div className="run-meter" data-done={recorded === counted.length || undefined}>
        <ol aria-hidden="true">{counted.map((act) => <li key={act.id} data-done={act.confirmedAt ? true : undefined} />)}</ol>
        <p>{recorded === counted.length ? "Every act confirmed" : `${recorded} of ${plural(counted.length, "act")} confirmed`}</p>
      </div>}

      <ol className="run-timeline">
        {day.acts.map((booking) => {
          const schedule = booking.performance;
          const times = showTimes(booking);
          const { reason } = calendarAttendance(booking, today);
          const format = schedule?.sets && schedule.minutesPerSet ? schedule.sets + " × " + schedule.minutesPerSet + " min" : "";
          const notes = [
            schedule?.requests ? ["Special requests", schedule.requests] : null,
            schedule?.technicalNotes ? ["Technical notes", schedule.technicalNotes] : null,
          ].filter((note) => note !== null);
          const state = booking.cancelled ? "cancelled" : booking.tentative ? "tentative" : booking.confirmedAt ? "done" : "open";
          const status = booking.cancelled ? "Cancelled" : booking.tentative ? "Not confirmed" : booking.confirmedAt ? "Played" : booking.workflow.label;
          return <li id={"calendar-act-" + booking.id} key={booking.id} className="run-slot" data-state={state}>
            <div className="run-clock">
              <b>{times?.start || "TBC"}</b>
              {times?.end && times.end !== times.start && <span>to {times.end}</span>}
            </div>
            <div className="run-card">
              <div className="run-card-main">
                <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>
                  <a href={href(bookingDestination(booking.id))}>{booking.act}</a>
                </h3>
                <p className="run-card-meta">
                  <span className="run-chip" data-state={state}>
                    {state === "done" && <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                    {status}
                  </span>
                  {format && <span>{format}</span>}
                  {booking.members.length > 0 && <span>{plural(booking.members.length, "musician")}</span>}
                </p>
                {notes.length > 0 && <details className="run-card-notes"><summary>Notes from the band</summary>
                  <dl>{notes.map(([label, note]) => <div key={label}><dt>{label}</dt><dd>{note}</dd></div>)}</dl></details>}
              </div>
              {!reason && <button type="button" className={booking.confirmedAt ? "focus-all" : "calm-primary"}
                onClick={(event) => onConfirm(booking, event.currentTarget)}>
                {booking.confirmedAt ? "Update attendance" : "Confirm performance"}
              </button>}
            </div>
          </li>;
        })}
      </ol>
    </article>
  );
}
