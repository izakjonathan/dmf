"use client";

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
              <td>{day.activeCount}{day.cancelledCount > 0 && <small>{day.cancelledCount} cancelled</small>}</td>
              <td>{!day.activeCount || !day.date || day.date > today ? "—" : <span className="desk-ledger-status"
                data-tone={recorded === day.activeCount ? "venue" : undefined}>{recorded} / {day.activeCount} recorded</span>}</td>
            </tr>;
          })}</tbody>
        </table>
        {!visible.length && <p className="desk-ledger-empty" role="status">No shows in this date range.</p>}
      </div>
      {selected && <aside id="desktop-running-order" className="desk-ledger-detail run-panel" aria-label="Running order">
        <header className="run-head">
          <div>
            <p className="run-eyebrow">Running order{selected.date && " · " + (selected.date === today ? "Today" : weekday.format(dateValue(selected.date)))}</p>
            <h2>{dateLabel(selected.date)}</h2>
            <p className="run-meta">
              {selected.activeCount} {selected.activeCount === 1 ? "act" : "acts"}
              {selected.start && " · " + setTime(selected.start, selected.end) + (selected.overnight ? " +1" : "")}
              {selected.partlyScheduled && " · some times pending"}
            </p>
          </div>
          {datePlan?.available && <button type="button" className="secondary" onClick={(event) =>
            onConfirmDate(selected.date, datePlan.acts, event.currentTarget)}>Confirm this date</button>}
        </header>
        <ol className="run-list">
          {selected.acts.map(booking => {
            const schedule = booking.performance;
            const { reason } = calendarAttendance(booking, today);
            const notes = [
              schedule?.sets && schedule.minutesPerSet ? ["Set format", schedule.sets + " × " + schedule.minutesPerSet + " min"] : null,
              schedule?.requests ? ["Special requests", schedule.requests] : null,
              schedule?.technicalNotes ? ["Technical notes", schedule.technicalNotes] : null,
            ].filter(note => note !== null);
            const soundcheck = schedule?.soundcheck === "No" ? "" : schedule?.soundcheckTime || "";
            const state = booking.cancelled ? "cancelled" : booking.confirmedAt ? "done" : "open";
            return <li id={"calendar-act-" + booking.id} key={booking.id} className="run-act" data-state={state}>
              <div className="run-time" aria-label={"Set time " + setTime(schedule?.start, schedule?.end)}>
                <strong>{schedule?.start || "—"}</strong>
                <span>{schedule?.end || (schedule?.start ? "" : "TBC")}</span>
              </div>
              <div className="run-body">
                <div className="run-title">
                  <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h3>
                  <span className="desk-ledger-status" data-tone={booking.cancelled ? undefined : booking.confirmedAt ? "venue" : "waiting"}>
                    {booking.cancelled ? "Cancelled" : booking.confirmedAt ? "Attendance recorded" : booking.workflow.label}
                  </span>
                </div>
                <p className="run-times">
                  <span><i>Get-in</i> {schedule?.getIn || <em>TBC</em>}</span>
                  <span><i>Soundcheck</i> {schedule?.soundcheck === "No" ? <em>None</em> : soundcheck || <em>TBC</em>}</span>
                </p>
                {notes.length > 0 && <details className="run-notes"><summary>Set notes</summary>
                  <dl>{notes.map(([label, note]) => <div key={label}><dt>{label}</dt><dd>{note}</dd></div>)}</dl></details>}
                <div className="run-actions">
                  {!reason && <button type="button" className={booking.confirmedAt ? "secondary" : "action-primary"} onClick={(event) => onConfirm(booking, event.currentTarget)}>
                    {booking.confirmedAt ? "Update attendance" : "Confirm performance"}
                  </button>}
                  <a className="desk-ledger-link" href={href(bookingDestination(booking.id))}>Open booking <span aria-hidden="true">→</span></a>
                </div>
              </div>
            </li>;
          })}
        </ol>
      </aside>}
    </div>
  </>;
}
