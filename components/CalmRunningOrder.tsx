"use client";

import { useState } from "react";
import { calendarAttendance, showTimes, type CalendarBooking, type calendarDays } from "@/lib/calendar-view";
import { dateAttendancePlan } from "@/lib/bookings";
import { bookingDestination } from "@/lib/workflow-copy";
import { StatusMark } from "./CalmBookings";
import { NightResultCard } from "./NightResult";
import { useWorkspaceHref } from "./WorkspaceSurface";

type Day = ReturnType<typeof calendarDays<CalendarBooking>>[number];
const ranges = [["upcoming", "Upcoming"], ["past", "Past shows"], ["undated", "Date pending"]] as const;
type Range = (typeof ranges)[number][0];

const at = (day: string) => new Date(day + "T12:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const longDay = fmt({ weekday: "long", day: "numeric", month: "long" });
const weekdayLong = fmt({ weekday: "long" });
const monthShort = fmt({ month: "short" });
const plural = (count: number, word: string) => count + " " + word + (count === 1 ? "" : "s");

/**
 * The running order in the new layout: the nights on the left, and the chosen night with its acts beside them.
 * Confirming a performance or a whole night hands back to the calendar, which owns the confirmation dialogs.
 */
export default function CalmRunningOrder({ days, today, revision, targetDay, onBack, onConfirm, onConfirmDate }: {
  days: Day[];
  /** Changes with every save, so the result of the night follows attendance and ticket sales. */
  revision: number;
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
      <header className="calm-head">
        <div>
          <h1 id="calm-run-title">Running order</h1>
          <p>Who plays when, and confirming who played</p>
        </div>
        {onBack && <div className="head-tools"><button type="button" className="desk-soft" onClick={onBack}>Month view</button></div>}
      </header>

      <div className="desk-segments" role="group" aria-label="Show dates">
        {ranges.map(([id, label]) => <button key={id} type="button" aria-pressed={range === id}
          onClick={() => { setRange(id); setDay(undefined); }}>{label}<span>{days.filter((day) => rangeOf(day) === id).length}</span></button>)}
      </div>

      {ordered.length > 0 ? <div className="run-split">
        <section className="run-nights desk-card" aria-labelledby="run-nights-title">
          <h2 id="run-nights-title">Nights <span>{ordered.length}</span></h2>
          <ul>
            {ordered.map((day) => {
              const recorded = day.acts.filter((act) => !act.cancelled && act.confirmedAt).length;
              const done = Boolean(day.date) && day.activeCount > 0 && recorded === day.activeCount;
              return <li key={day.date || "undated"}><button type="button" className="night-row" aria-pressed={selected?.date === day.date}
                aria-controls="calm-night" onClick={() => setDay(day.date)}>
                <span className="row-date" data-today={day.date === today || undefined}>
                  <b>{day.date ? Number(day.date.slice(8)) : "?"}</b>
                  <small>{day.date ? monthShort.format(at(day.date)) : "No date"}</small>
                </span>
                <span className="row-what">
                  <strong>{!day.date ? "Date pending" : day.date === today ? "Tonight" : weekdayLong.format(at(day.date))}</strong>
                  <small>{day.activeCount ? [plural(day.activeCount, "act"), day.start && "from " + day.start].filter(Boolean).join(", ")
                    : day.acts.some((act) => act.tentative) ? "Not confirmed" : "Cancelled"}</small>
                </span>
                {done && <span className="desk-pill" data-kind="done"><StatusMark kind="done" />Confirmed</span>}
              </button></li>;
            })}
          </ul>
        </section>

        {selected && <Night day={selected} today={today} revision={revision} href={href} plan={plan} onConfirm={onConfirm} onConfirmDate={onConfirmDate} />}
      </div> : <p className="run-none desk-card">No shows in this range.</p>}
    </section>
  );
}

function Night({ day, today, revision, href, plan, onConfirm, onConfirmDate }: {
  day: Day;
  today: string;
  revision: number;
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
      plural(day.activeCount, "act")].filter(Boolean).join(", ");
  // One solid button per view: the whole night when that is possible, otherwise the first act still to confirm.
  const lead = plan?.available ? undefined : day.acts.find((act) => !act.confirmedAt && !calendarAttendance(act, today).reason)?.id;

  return (
    <article id="calm-night" className="run-tonight desk-card" aria-labelledby="calm-night-title" aria-live="polite">
      <header className="today-stage">
        <div className="stage-panel desk-glass">
          <div>
            <h2 id="calm-night-title">{title}</h2>
            <p>{when}{day.partlyScheduled && ", some times pending"}</p>
          </div>
          {plan?.available && <div className="stage-actions"><button type="button" className="calm-primary" onClick={(event) => onConfirmDate(day.date, plan.acts, event.currentTarget)}>
            Confirm the night</button></div>}
        </div>
      </header>

      {showMeter && <div className="run-count" data-done={recorded === counted.length || undefined}>
        <ol aria-hidden="true">{counted.map((act) => <li key={act.id} data-done={act.confirmedAt ? true : undefined} />)}</ol>
        <p>{recorded === counted.length ? "Every act confirmed" : `${recorded} of ${plural(counted.length, "act")} confirmed`}</p>
      </div>}

      {day.date && counted.length > 0 && <NightResultCard key={day.date} date={day.date} revision={revision} />}

      <ol className="run-acts">
        {day.acts.map((booking) => {
          const schedule = booking.performance;
          const times = showTimes(booking);
          const { reason } = calendarAttendance(booking, today);
          const meta = [
            schedule?.sets && schedule.minutesPerSet ? schedule.sets + " × " + schedule.minutesPerSet + " min" : "",
            booking.members.length > 0 ? plural(booking.members.length, "musician") : "Lineup coming",
          ].filter(Boolean).join(", ");
          const notes = [
            schedule?.requests ? ["Special requests", schedule.requests] : null,
            schedule?.technicalNotes ? ["Technical notes", schedule.technicalNotes] : null,
          ].filter((note) => note !== null);
          const [kind, status] = booking.cancelled ? ["done", "Cancelled"] as const : booking.tentative ? ["pencil", "Not confirmed"] as const
            : booking.confirmedAt ? ["done", "Played"] as const : [reason ? "wait" : "you", booking.workflow.label] as const;
          return <li id={"calendar-act-" + booking.id} key={booking.id} className="run-act" data-cancelled={booking.cancelled || undefined}
            data-played={(booking.confirmedAt && !booking.cancelled) || undefined}>
            <div className="act-time"><b>{times?.start || "TBC"}</b>{times?.end && times.end !== times.start && <small>to {times.end}</small>}</div>
            <div className="act-what">
              <h3 id={"calendar-title-" + booking.id} tabIndex={-1}><a href={href(bookingDestination(booking.id))}>{booking.act}</a></h3>
              <p>{meta}</p>
            </div>
            <span className="desk-pill" data-kind={booking.cancelled ? undefined : kind}>{!booking.cancelled && <StatusMark kind={kind} />}{status}</span>
            {!reason && <button type="button" className={booking.id === lead ? "calm-primary" : "desk-soft"}
              onClick={(event) => onConfirm(booking, event.currentTarget)}>
              {booking.confirmedAt ? "Update attendance" : "Confirm performance"}
            </button>}
            {notes.length > 0 && <dl>{notes.map(([label, note]) => <div key={label}><dt>{label}</dt><dd>{note}</dd></div>)}</dl>}
          </li>;
        })}
      </ol>
    </article>
  );
}
