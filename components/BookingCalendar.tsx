"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { calendarAttendance, calendarClock, calendarDays, calendarNextSet, type CalendarBooking } from "@/lib/calendar-view";
import type { WorkspaceView } from "@/lib/workspace-view";
import { AttendanceEditor, type AttendanceInput } from "./AttendanceEditor";
import { DeskHeader, WorkspaceIcon } from "./WorkspaceChrome";

const employeeKey = "stagebook-employee";
const dayMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const cueDate = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const pending = "Not set";

export default function BookingCalendar({
  snapshot,
  accept,
  refresh,
  focusBooking,
}: {
  snapshot: WorkspaceView & { checkedAt: number };
  accept: (view: WorkspaceView) => void;
  refresh: (force?: boolean) => Promise<void>;
  focusBooking?: string;
}) {
  const [{ date, time }, setClock] = useState(() => calendarClock());
  const days = calendarDays(snapshot.bookings, date);
  const next = calendarNextSet(days, date, time);
  const sections = [
    { id: "today", title: "Today", days: days.filter((day) => day.date === date) },
    { id: "upcoming", title: "Upcoming", days: days.filter((day) => day.date > date) },
    { id: "past", title: "Past shows", days: days.filter((day) => day.date && day.date < date) },
    { id: "undated", title: "Date not set", days: days.filter((day) => !day.date) },
  ];
  const targetDay = days.find((day) => day.acts.some((act) => act.id === focusBooking));
  const root = useRef<HTMLElement>(null);
  const handledFocus = useRef("");
  const openingButton = useRef<HTMLButtonElement>(null);
  const [dialogId, setDialogId] = useState("");
  const [employee, setEmployee] = useState("");
  const [notice, setNotice] = useState("");
  const current = snapshot.bookings.find((booking) => booking.id === dialogId);

  useEffect(() => {
    try { setEmployee(sessionStorage.getItem(employeeKey) || ""); } catch { /* Optional convenience. */ }
  }, []);
  useEffect(() => {
    const updateDate = () => {
      const { date, time } = calendarClock();
      setClock((previous) => previous.date === date && previous.time === time ? previous : { date, time });
    };
    const timer = window.setInterval(updateDate, 30_000);
    document.addEventListener("visibilitychange", updateDate);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", updateDate);
    };
  }, []);
  useEffect(() => {
    if (!focusBooking) {
      handledFocus.current = "";
      return;
    }
    if (!targetDay || handledFocus.current === focusBooking) return;
    if (focusAct(focusBooking)) handledFocus.current = focusBooking;
  }, [focusBooking, targetDay]);

  function focusAct(id: string) {
    const act = document.getElementById("calendar-act-" + id);
    if (!act || !root.current?.contains(act)) return false;
    const disclosure = act.closest("details");
    if (disclosure) disclosure.open = true;
    const heading = act.querySelector<HTMLElement>("h3");
    heading?.focus({ preventScroll: true });
    act.scrollIntoView?.({ block: "nearest" });
    return true;
  }
  function close() {
    setDialogId("");
    requestAnimationFrame(() => openingButton.current?.focus({ preventScroll: true }));
  }
  async function save(booking: CalendarBooking, data: AttendanceInput) {
    const result = await fetch("/api/bookings?desk=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "attendance", id: booking.id, data }),
    });
    const incoming = await result.json();
    if (!result.ok) throw Error(incoming.error || "Could not record this performance. Try again.");
    if (incoming.workspace && incoming.bookings) accept(incoming);
    else {
      try { await refresh(true); } catch { /* The mutation succeeded; do not invite a second confirmation. */ }
    }
    try { sessionStorage.setItem(employeeKey, data.by); } catch { /* Only convenience. */ }
    setEmployee(data.by);
    setNotice("Performance recorded for " + booking.act + ".");
    close();
  }

  return (
    <section ref={root} className="calendar-page" aria-label="Calendar">
      <DeskHeader title="Calendar" />
      {notice && <p className="banner calendar-notice" role="status">{notice}</p>}
      {focusBooking && !targetDay && <p role="status">That act isn’t available in the calendar.</p>}
      {!days.length && <p className="calendar-empty">No acts are on the calendar yet.</p>}
      <div className="calendar-layout" data-cue={next ? (next.date === date ? "today" : "upcoming") : undefined}>
        {next && <aside className="calendar-cue" aria-label="Next set">
          <button type="button" className="calendar-cue-link" onClick={() => focusAct(next.id)}>
            <span className="calendar-cue-label">Next set <span>{next.date === date ? "Today"
              : cueDate.format(new Date(next.date + "T00:00:00Z"))}</span></span>
            <time className="calendar-cue-time" dateTime={next.date + "T" + next.start}>{next.start}</time>
            <span className="calendar-cue-name">{next.act}</span>
            <span className="calendar-cue-arrow" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4l8 8m-6 0h6V6" />
              </svg>
            </span>
            <span className="sr-only">Jump to act</span>
          </button>
        </aside>}
        <div className="calendar-schedule">
          {sections.filter((section) => section.days.length).map((section) => (
            <section key={section.id} className="calendar-period" data-period={section.id}
              aria-labelledby={"calendar-period-" + section.id}>
              <h2 className="calendar-period-title" id={"calendar-period-" + section.id}>{section.title}</h2>
              <div className="calendar-days">
                {section.days.map((day) => {
                  const showDate = day.date ? new Date(day.date + "T00:00:00Z") : null;
                  return (
                    <details key={day.date} className="calendar-day" data-dated={Boolean(showDate)}
                      open={section.id === "today" && !focusBooking}>
                      <summary className="calendar-day-title">
                        {showDate && <time className="calendar-date-stamp" dateTime={day.date} aria-label={showDate.getUTCDate() + " " + dayMonth.format(showDate)}>
                          <b>{showDate.getUTCDate()}</b><span>{dayMonth.format(showDate)}</span>
                        </time>}
                        <span className="calendar-day-copy">
                          {showDate && <span className="calendar-day-date">
                            {weekday.format(showDate)} <span className="calendar-day-year">{showDate.getUTCFullYear()}</span>
                          </span>}
                          <span className="calendar-day-meta">
                            <span>{day.activeCount} {day.activeCount === 1 ? "act" : "acts"}
                              {day.cancelledCount > 0 && <> · {day.cancelledCount} cancelled</>}
                            </span>
                            {day.activeCount > 0 && <span>{day.start && day.end ? <>
                              {day.start}–{day.end}{day.overnight && " (next day)"}
                              {day.partlyScheduled && <span className="calendar-more-times"> · Some times pending</span>}
                            </> : day.start ? <>From {day.start} · End time pending</> : "Set times pending"}</span>}
                          </span>
                        </span>
                        <span className="calendar-disclosure" aria-hidden="true"><span className="calendar-chevron" /></span>
                      </summary>
                      <div className="calendar-acts">
                        {day.acts.map((booking) => (
                          <CalendarAct booking={booking} key={booking.id} date={date} next={booking.id === next?.id} onOpen={(button) => {
                            openingButton.current = button;
                            setNotice("");
                            setDialogId(booking.id);
                          }} />
                        ))}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
      {current && <ConfirmationDialog key={current.id} booking={current} date={date} employee={employee}
        onClose={close} onSave={(data) => save(current, data)} />}
    </section>
  );
}

function CalendarAct({ booking, date, next, onOpen }: {
  booking: CalendarBooking;
  date: string;
  next: boolean;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const schedule = booking.performance;
  const { reason } = calendarAttendance(booking, date);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const onShowDay = booking.date === date;
  const overnight = schedule?.start && schedule?.end && schedule.end < schedule.start;
  const musicians = booking.members.map(({ name }) => name).filter(Boolean);
  const notes = [
    { label: "Special requests", value: schedule?.requests },
    { label: "Technical notes", value: schedule?.technicalNotes },
  ].filter((note) => note.value?.trim());
  const recorded = Boolean(booking.confirmedAt && !booking.cancelled);
  const title = recorded ? "Update attendance" : "Confirm performance";
  return (
    <article id={"calendar-act-" + booking.id} className="calendar-act" data-next-set={next || undefined}
      aria-labelledby={"calendar-title-" + booking.id}>
      <p className="calendar-stage-time" aria-label="On-stage times">
        {schedule?.start && schedule?.end ? <>
          <span>{schedule.start}</span><small>to {schedule.end}</small>{overnight && <small>next day</small>}
        </> : schedule?.start ? <><span>{schedule.start}</span><small>end pending</small></>
          : schedule?.end ? <><span>{schedule.end}</span><small>start pending</small></>
            : <small>Times pending</small>}
      </p>
      <header className="calendar-act-title">
        <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h3>
        <span className={!reason && !recorded && booking.workflow.action === "confirm" ? "sr-only" : "booking-status"}
          data-action={booking.workflow.action}>{booking.workflow.label}</span>
      </header>
      {onShowDay && <p className="calendar-act-call">
        <span>Get-in <strong>{schedule?.getIn || pending}</strong></span>
        <span>Soundcheck <strong>{schedule?.soundcheck === "No" ? "None" : schedule?.soundcheckTime
          || (schedule?.soundcheck === "Yes" ? "Time pending" : pending)}</strong></span>
      </p>}
      <div className="calendar-act-controls">
        <button type="button" className="calendar-details-toggle" aria-expanded={detailsOpen}
          aria-controls={"calendar-facts-" + booking.id} onClick={() => setDetailsOpen(!detailsOpen)}>
          Lineup &amp; notes <span className="calendar-chevron" aria-hidden="true" />
        </button>
        {!reason && <button type="button" className={recorded ? "secondary" : "action-primary"}
          onClick={(event) => onOpen(event.currentTarget)}>{title}</button>}
      </div>
      <div className="calendar-act-details" id={"calendar-facts-" + booking.id} hidden={!detailsOpen}>
        <dl className="calendar-act-facts">
          {!onShowDay && <>
          <div><dt>Get-in</dt><dd>{schedule?.getIn || pending}</dd></div>
          <div><dt>Soundcheck</dt><dd>{schedule?.soundcheck === "No" ? "None" : schedule?.soundcheckTime
            ? schedule.soundcheckTime : schedule?.soundcheck === "Yes" ? "Time pending" : pending}</dd></div>
          </>}
          <div><dt>Lineup</dt><dd>
            {booking.expectedMembers ? `${booking.expectedMembers} ${booking.expectedMembers === 1 ? "musician" : "musicians"}` : "Count pending"}
            <span className="calendar-lineup-names">{musicians.length ? musicians.join(", ") : "No names registered yet."}</span>
          </dd></div>
          {schedule?.genre?.trim() && <div><dt>Genre</dt><dd>{schedule.genre}</dd></div>}
          {booking.promotion?.bio?.trim() && <div><dt>About</dt><dd>{booking.promotion.bio}</dd></div>}
          {notes.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          {recorded && !reason && <div><dt>Attendance</dt><dd className="calendar-confirmed">
            Performance recorded{booking.confirmedBy && <> · {booking.confirmedBy}</>}
          </dd></div>}
        </dl>
      </div>
    </article>
  );
}

function ConfirmationDialog({ booking, date, employee, onSave, onClose }: {
  booking: CalendarBooking;
  date: string;
  employee: string;
  onSave: (data: AttendanceInput) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const [by, setBy] = useState(employee);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const { canConfirmAsAgreed, reason } = calendarAttendance(booking, date);
  const showEditor = editing || !canConfirmAsAgreed;
  const dialogTitle = booking.confirmedAt ? "Update attendance" : showEditor ? "Record attendance" : "Confirm performance";
  const members = booking.members.map((member) => ({
    ...member,
    attendanceLocked: Boolean(member.exceptionResolution ||
      (booking.companyFirst && member.signed) ||
      (booking.artistFirst && !booking.companyFirst && booking.approvedVersion === booking.version)),
  }));
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => { heading.current?.focus(); }, [dialogTitle]);
  async function submit(data: AttendanceInput) {
    if (submitting.current || reason) return;
    const name = data.by.trim();
    if (name.length < 2) {
      setError("Enter the name of the employee confirming the act.");
      return;
    }
    if (!data.note.trim() && (members.length !== booking.expectedMembers ||
        data.members.some(({ status }) => status !== "played"))) {
      setError("Describe what changed or note who performed without registering.");
      return;
    }
    submitting.current = true;
    setError("");
    setBusy(true);
    try {
      await onSave({ ...data, by: name });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canConfirmAsAgreed || showEditor) return;
    void submit({ by, note: "", members: members.map(({ id }) => ({ id, status: "played" })) });
  }
  return (
    <dialog ref={dialog} className="dialog calendar-dialog" aria-labelledby="calendar-confirm-title"
      onCancel={(event) => { event.preventDefault(); if (!submitting.current) onClose(); }}>
      <div className="dialog-inner">
        <button type="button" className="action-icon close" aria-label="Close confirmation"
          disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button>
        <header className="calendar-dialog-heading">
          <h2 ref={heading} tabIndex={-1} autoFocus id="calendar-confirm-title">{dialogTitle}</h2>
          <p className="calendar-dialog-act">{booking.act}</p>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {reason ? <p>{reason}</p> : <>
          <form onSubmit={confirm} className="calendar-confirm-form" id="calendar-employee-form">
            <label>
              Employee name
              <input name="by" autoComplete="name" minLength={2} maxLength={300} required
                disabled={busy} value={by} onChange={(event) => { setBy(event.target.value); setError(""); }} />
            </label>
          </form>
          {showEditor ? <div className="calendar-exceptions">
            <AttendanceEditor booking={{ ...booking, members }} busy={busy} by={by} inline
              onSave={(data) => { void submit(data); }} />
            {canConfirmAsAgreed && <button type="button" className="action-quiet" disabled={busy} onClick={() => {
              setError("");
              setEditing(false);
            }}>Confirm as planned instead</button>}
          </div> : <div className="calendar-dialog-actions">
            <button type="submit" form="calendar-employee-form" className="action-primary" disabled={busy}
              >{busy ? "Saving…" : "Confirm performance"}</button>
            <button type="button" className="action-quiet" disabled={busy} onClick={() => setEditing(true)}>Record a change</button>
          </div>}
        </>}
      </div>
    </dialog>
  );
}
