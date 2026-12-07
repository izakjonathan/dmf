"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { calendarAttendance, calendarClock, calendarDays, calendarSpotlight, type CalendarBooking } from "@/lib/calendar-view";
import type { WorkspaceView } from "@/lib/workspace-view";
import { AttendanceEditor, type AttendanceInput } from "./AttendanceEditor";
import { DeskHeader, WorkspaceIcon } from "./WorkspaceChrome";

const employeeKey = "stagebook-employee";
const dayMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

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
  const [allPast, setAllPast] = useState(false);
  const sections = [
    { id: "today", title: "Today", days: days.filter((day) => day.date === date) },
    { id: "upcoming", title: "Next up", days: days.filter((day) => day.date > date) },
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
    const collapse = () => root.current?.querySelectorAll<HTMLDetailsElement>(".calendar-day[open]")
      .forEach((card) => { card.open = false; });
    window.addEventListener("pagehide", collapse);
    return () => window.removeEventListener("pagehide", collapse);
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
    <section ref={root} className="calendar-page" data-has-dates={days.length > 0 || undefined} aria-label="Calendar">
      <DeskHeader title="Calendar" />
      {notice && <p className="banner calendar-notice" role="status">{notice}</p>}
      {focusBooking && !targetDay && <p role="status">That act isn’t available in the calendar.</p>}
      {!days.length && <p className="calendar-empty">No acts are on the calendar yet.</p>}
      {sections.filter((section) => section.days.length).map((section) => (
        <section key={section.id} className="calendar-period" data-period={section.id}
          aria-labelledby={"calendar-period-" + section.id}>
          <header className="calendar-period-head">
            <h2 className="calendar-period-title" id={"calendar-period-" + section.id}>{section.title}</h2>
            {section.id === "past" && section.days.length > 3 &&
              <button type="button" className="calendar-past-toggle" aria-expanded={allPast}
                aria-controls="calendar-days-past" onClick={() => setAllPast(!allPast)}>
                {allPast ? "Show recent" : "See all"} <span aria-hidden="true">→</span>
              </button>}
          </header>
          <div className="calendar-days" id={"calendar-days-" + section.id}>
            {section.days.map((day, index) => {
              const showDate = day.date ? new Date(day.date + "T00:00:00Z") : null;
              const scheduled = Boolean(day.start && day.end);
              const window = day.activeCount > 0 && day.start
                ? scheduled ? day.start + "–" + day.end + (day.overnight ? " (next day)" : "") : "From " + day.start
                : "";
              return (
                <details key={day.date} className="calendar-day" data-dated={Boolean(showDate)}
                  hidden={section.id === "past" && index > 2 && !allPast && targetDay?.date !== day.date}>
                  <summary className="calendar-day-title">
                    {showDate && <time className="calendar-date-stamp" dateTime={day.date}
                      aria-label={showDate.getUTCDate() + " " + dayMonth.format(showDate) + " " + showDate.getUTCFullYear()}>
                      <b>{String(showDate.getUTCDate()).padStart(2, "0")}</b>
                      <span>{dayMonth.format(showDate)}</span>
                    </time>}
                    <span className="calendar-day-copy">
                      <span className="calendar-day-name">
                        {showDate ? weekday.format(showDate) : "Unscheduled"}
                        {showDate && showDate.getUTCFullYear() !== Number(date.slice(0, 4)) && <> {showDate.getUTCFullYear()}</>}
                        {" · "}{day.activeCount} {day.activeCount === 1 ? "act" : "acts"}
                      </span>
                      {(window || day.cancelledCount > 0) && <span className="calendar-day-meta">
                        {window}
                        {day.cancelledCount > 0 && <>{window && " · "}{day.cancelledCount} cancelled</>}
                      </span>}
                    </span>
                    {day.partlyScheduled && <span className="calendar-date-pending">Times pending</span>}
                    <span className="calendar-disclosure" aria-hidden="true"><span className="calendar-chevron" /></span>
                  </summary>
                  <div className="calendar-acts">
                    {day.acts.map((booking) => (
                      <CalendarAct booking={booking} key={booking.id} date={date} time={time} onOpen={(button) => {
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
      {current && <ConfirmationDialog key={current.id} booking={current} date={date} employee={employee}
        onClose={close} onSave={(data) => save(current, data)} />}
    </section>
  );
}

function CalendarAct({ booking, date, time, onOpen }: {
  booking: CalendarBooking;
  date: string;
  time: string;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const schedule = booking.performance;
  const { reason } = calendarAttendance(booking, date);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const overnight = schedule?.start && schedule?.end && schedule.end < schedule.start;
  const musicians = booking.members.map(({ name }) => name).filter(Boolean);
  const notes = [
    { label: "Special requests", value: schedule?.requests },
    { label: "Technical notes", value: schedule?.technicalNotes },
  ].filter((note) => note.value?.trim());
  const recorded = Boolean(booking.confirmedAt && !booking.cancelled);
  const title = recorded ? "Update attendance" : "Confirm performance";
  const label = booking.cancelled ? "Cancelled" : !booking.date ? "Date pending" : booking.date > date ? "Upcoming set"
    : booking.date < date ? "Past set" : calendarSpotlight([booking], time)?.label || "Today’s running order";
  return (
    <article id={"calendar-act-" + booking.id} className="calendar-act"
      aria-labelledby={"calendar-title-" + booking.id}>
      <header className="calendar-act-title">
        <p>{label}</p>
        <h3 id={"calendar-title-" + booking.id} tabIndex={-1}
          data-name-size={booking.act.length > 30 ? "long" : booking.act.length > 12 ? "medium" : undefined}>{booking.act}</h3>
      </header>
      <dl className="calendar-lead-timing">
        <div><dt>Get-in</dt><dd>{schedule?.getIn || "Not set"}</dd></div>
        <div><dt>On stage</dt><dd>{schedule?.start || "Not set"}</dd></div>
        <div><dt>Curtain{overnight && <small> · next day</small>}</dt><dd>{schedule?.end || "Not set"}</dd></div>
      </dl>
      <div className="calendar-act-controls">
        {!reason && <button type="button" className="action-primary"
          onClick={(event) => onOpen(event.currentTarget)}>{title}<WorkspaceIcon name="arrow" /></button>}
        {booking.workflow.action !== "confirm" || recorded
          ? <span className="calendar-lead-status booking-status" data-action={booking.workflow.action}>{booking.workflow.label}</span>
          : !reason && <span className="sr-only">{booking.workflow.label}</span>}
        <div className="calendar-lead-footer">
          <span>{schedule?.soundcheck === "No" ? "No soundcheck" : schedule?.soundcheckTime
            ? "Soundcheck " + schedule.soundcheckTime
            : schedule?.soundcheck === "Yes" ? "Soundcheck time pending" : "Soundcheck not set"}</span>
          <span aria-hidden="true">·</span>
          <button type="button" className="calendar-details-toggle" aria-expanded={detailsOpen}
            aria-controls={"calendar-facts-" + booking.id} onClick={() => setDetailsOpen(!detailsOpen)}>
            Lineup &amp; notes <span className="calendar-chevron" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="calendar-act-details" id={"calendar-facts-" + booking.id} hidden={!detailsOpen}>
        <dl className="calendar-act-facts">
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
