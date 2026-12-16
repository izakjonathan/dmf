"use client";

import { showTimes } from "@/lib/calendar-view";
import { useState } from "react";
import { calendarAttendance, type CalendarBooking, type calendarDays } from "@/lib/calendar-view";
import { dateAttendancePlan } from "@/lib/bookings";
import { bookingDestination } from "@/lib/workflow-copy";
import { useWorkspaceHref } from "./WorkspaceSurface";

type Day = ReturnType<typeof calendarDays<CalendarBooking>>[number];
const ranges = [["upcoming", "Upcoming"], ["past", "Past shows"], ["undated", "Date pending"]] as const;
type Range = (typeof ranges)[number][0];

const fullDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const dateValue = (day: string) => new Date(day + "T12:00:00Z");
const dateLabel = (day: string) => day ? fullDate.format(dateValue(day)) : "Date pending";
const setTime = (start?: string, end?: string) => start ? (end ? start + "–" + end : start) : "Time pending";
const stripDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const plural = (count: number, word: string) => count + " " + word + (count === 1 ? "" : "s");

export default function DesktopCalendar({ days, today, targetDay, onConfirm, onConfirmDate }: {
  days: Day[];
  today: string;
  targetDay?: Day;
  onConfirm: (booking: CalendarBooking, button: HTMLButtonElement) => void;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
}) {
  const href = useWorkspaceHref();
  const dayRange = (day: Day): Range => !day.date ? "undated" : day.date < today ? "past" : "upcoming";
  const [rangeChoice, setRange] = useState<Range>();
  const [dayChoice, setDay] = useState<string>();
  const firstDay = targetDay ?? days[0];
  const range = rangeChoice ?? (firstDay ? dayRange(firstDay) : "upcoming");
  const visible = days.filter(day => dayRange(day) === range);
  const selected = visible.find(day => day.date === (dayChoice ?? targetDay?.date)) ?? visible[0];
  const datePlan = selected && dateAttendancePlan(selected.acts, selected.date, today);

  return <>
    <div className="desk-ledger-toolbar">
      <div className="desk-ledger-filters" role="group" aria-label="Calendar date range">
        {ranges.map(([id, label]) => <button key={id} type="button" aria-pressed={range === id}
          onClick={() => { setRange(id); setDay(undefined); }}>{label} <span>{days.filter(day => dayRange(day) === id).length}</span></button>)}
      </div>
      <span className="desk-ledger-zone">Copenhagen time</span>
    </div>
    <div className="desk-ledger-grid desk-calendar-grid">
      <div className="desk-ledger-table-wrap" role="region" aria-label="Show dates" tabIndex={0}>
        <table className="desk-ledger-table">
          <thead><tr><th scope="col">Show date</th><th scope="col">Running time</th><th scope="col">Acts</th><th scope="col">Attendance</th></tr></thead>
          <tbody>{visible.map(day => {
            const recorded = day.acts.filter(act => !act.cancelled && act.confirmedAt).length;
            return <tr key={day.date} data-selected={selected?.date === day.date || undefined} onClick={() => setDay(day.date)}>
              <th scope="row"><button id={"calendar-day-" + day.date} type="button" className="desk-ledger-select"
                aria-pressed={selected?.date === day.date} aria-controls="desktop-running-order" onClick={() => setDay(day.date)}>
                {dateLabel(day.date)}{day.date && <small>{day.date === today ? "Today" : weekday.format(dateValue(day.date))}</small>}
              </button></th>
              <td><span className="desk-ledger-date">{setTime(day.start, day.end)}{day.overnight && " +1"}</span>
                {day.partlyScheduled && day.start && <small>Some times pending</small>}</td>
              <td>{day.activeCount}{day.tentativeCount > 0 && <small>{day.tentativeCount} not confirmed</small>}{day.cancelledCount > 0 && <small>{day.cancelledCount} cancelled</small>}</td>
              <td>{!day.activeCount || !day.date || day.date > today ? "—" : <span className="desk-ledger-status"
                data-tone={recorded === day.activeCount ? "venue" : undefined}>{recorded} / {day.activeCount} recorded</span>}</td>
            </tr>;
          })}</tbody>
        </table>
        {!visible.length && <p className="desk-ledger-empty" role="status">No shows in this date range.</p>}
      </div>
      {visible.length > 1 && <div className="run-days" role="group" aria-label="Show dates">
        {visible.map(day => <button key={day.date} type="button" aria-pressed={selected?.date === day.date}
          aria-controls="desktop-running-order" onClick={() => setDay(day.date)}>
          <strong>{day.date ? (day.date === today ? "Tonight" : stripDay.format(dateValue(day.date))) : "Date pending"}</strong>
          <span>{plural(day.activeCount, "act")}</span>
        </button>)}
      </div>}
      {selected && <NightPanel day={selected} today={today} href={href} datePlan={datePlan}
        onConfirm={onConfirm} onConfirmDate={onConfirmDate} />}
    </div>
  </>;
}

function NightPanel({ day, today, href, datePlan, onConfirm, onConfirmDate }: {
  day: Day;
  today: string;
  href: (target: string) => string;
  datePlan: { available: boolean; acts: CalendarBooking[] } | undefined;
  onConfirm: (booking: CalendarBooking, button: HTMLButtonElement) => void;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
}) {
  const recorded = day.acts.filter(act => !act.cancelled && act.confirmedAt).length;
  const showMeter = Boolean(day.date) && day.date <= today && day.activeCount > 0;
  const when = !day.date ? "" : day.date === today ? "Tonight" : day.date < today ? "Played " + weekday.format(dateValue(day.date)) : weekday.format(dateValue(day.date));
  const range = day.start ? (day.end ? `from ${day.start} to ${day.end}${day.overnight ? " (next day)" : ""}` : `from ${day.start}`) : "times pending";
  return <aside id="desktop-running-order" className="desk-ledger-detail run-panel" aria-label="Running order">
    <header className="night-head">
      <div>
        <h2>{dateLabel(day.date)}</h2>
        <p className="night-when">{when ? when + " " : ""}{range}{day.partlyScheduled && ", some times pending"}</p>
      </div>
      {datePlan?.available && <button type="button" className="secondary" onClick={(event) =>
        onConfirmDate(day.date, datePlan.acts, event.currentTarget)}>Confirm the night</button>}
    </header>
    {showMeter && <div className="night-meter" data-done={recorded === day.activeCount || undefined}>
      <ol aria-hidden="true">{day.acts.filter(act => !act.cancelled && !act.tentative).map(act =>
        <li key={act.id} data-done={act.confirmedAt ? true : undefined} />)}</ol>
      <p>{recorded} of {plural(day.activeCount, "act")} confirmed</p>
    </div>}
    <ol className="run-list">
      {day.acts.map(booking => {
        const schedule = booking.performance;
        const times = showTimes(booking);
        const { reason } = calendarAttendance(booking, today);
        const format = schedule?.sets && schedule.minutesPerSet ? schedule.sets + " × " + schedule.minutesPerSet + " min" : "";
        const notes = [
          schedule?.requests ? ["Special requests", schedule.requests] : null,
          schedule?.technicalNotes ? ["Technical notes", schedule.technicalNotes] : null,
        ].filter(note => note !== null);
        const state = booking.cancelled ? "cancelled" : booking.tentative ? "tentative" : booking.confirmedAt ? "done" : "open";
        const status = booking.cancelled ? "Cancelled" : booking.confirmedAt ? "Performance confirmed" : booking.workflow.label;
        return <li id={"calendar-act-" + booking.id} key={booking.id} className="run-act" data-state={state}>
          <div className="run-time" aria-label={"Set time " + setTime(times?.start, times?.end)}>
            <strong>{times?.start || "TBC"}</strong>
            {times?.end && times.end !== times.start && <span>to {times.end}</span>}
          </div>
          <div className="run-body">
            <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>
              <a href={href(bookingDestination(booking.id))}>{booking.act}<span aria-hidden="true" className="run-chevron">›</span></a>
            </h3>
            <p className="run-status" data-tone={booking.cancelled || booking.tentative ? undefined : booking.confirmedAt ? "venue" : "waiting"}>
              <span>{status}</span>{format && <span>{format}</span>}
            </p>
            {notes.length > 0 && <details className="run-notes"><summary>Notes from the band</summary>
              <dl>{notes.map(([label, note]) => <div key={label}><dt>{label}</dt><dd>{note}</dd></div>)}</dl></details>}
            {!reason && <button type="button" className={"run-confirm" + (booking.confirmedAt ? " secondary" : "")}
              onClick={(event) => onConfirm(booking, event.currentTarget)}>
              {booking.confirmedAt ? "Update attendance" : "Confirm performance"}
            </button>}
          </div>
        </li>;
      })}
    </ol>
  </aside>;
}
