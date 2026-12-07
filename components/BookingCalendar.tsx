"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { calendarAttendance, calendarDays, type CalendarBooking } from "@/lib/calendar-view";
import { today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { AttendanceEditor, type AttendanceInput } from "./AttendanceEditor";
import { DeskHeader, WorkspaceIcon } from "./WorkspaceChrome";

const employeeKey = "stagebook-employee";
const calendarDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const pending = "Not provided";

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
  const date = today();
  const days = calendarDays(snapshot.bookings, date);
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
    if (!focusBooking) {
      handledFocus.current = "";
      return;
    }
    if (!targetDay || handledFocus.current === focusBooking) return;
    const act = document.getElementById("calendar-act-" + focusBooking);
    if (!act || !root.current?.contains(act)) return;
    const disclosure = act.closest("details");
    if (disclosure) disclosure.open = true;
    const heading = act.querySelector<HTMLElement>("h2");
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: "nearest" });
    handledFocus.current = focusBooking;
  }, [focusBooking, targetDay]);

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
      <DeskHeader title="Calendar" description="Expand a show date to see its acts and confirm performances." />
      {notice && <p className="banner calendar-notice" role="status">{notice}</p>}
      {focusBooking && !targetDay && <p role="status">That act isn’t available in the calendar.</p>}
      {!days.length && <p className="calendar-empty">No acts are on the calendar yet.</p>}
      {days.map((day) => (
        <details key={day.date} className="calendar-day">
          <summary className="calendar-day-title">
            <span className="calendar-day-date">{day.date ? (
              <time dateTime={day.date}>{calendarDate.format(new Date(day.date + "T00:00:00Z"))}</time>
            ) : "Date not set"}</span>
            <span className="calendar-day-meta">
              <span>{day.activeCount} {day.activeCount === 1 ? "act" : "acts"}
                {day.cancelledCount > 0 && <> · {day.cancelledCount} cancelled</>}
              </span>
              <span>{day.start && day.end ? <>
                {day.start}–{day.end}{day.overnight && " (next day)"}
                {day.partlyScheduled && <span className="calendar-more-times"> · Some times pending</span>}
              </> : day.start ? <>From {day.start} · End time pending</> : day.activeCount ? "Set times pending" : ""}</span>
            </span>
            <span className="calendar-chevron" aria-hidden="true" />
          </summary>
          <div className="calendar-acts">
            {day.acts.map((booking) => (
              <CalendarAct booking={booking} key={booking.id} date={date} onOpen={(button) => {
                openingButton.current = button;
                setNotice("");
                setDialogId(booking.id);
              }} />
            ))}
          </div>
        </details>
      ))}
      {current && <ConfirmationDialog key={current.id} booking={current} date={date} employee={employee}
        onClose={close} onSave={(data) => save(current, data)} />}
    </section>
  );
}

function CalendarAct({ booking, date, onOpen }: {
  booking: CalendarBooking;
  date: string;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const schedule = booking.performance;
  const { reason } = calendarAttendance(booking, date);
  const overnight = schedule?.start && schedule?.end && schedule.end < schedule.start;
  const musicians = booking.members.map(({ name }) => name).filter(Boolean);
  return (
    <article id={"calendar-act-" + booking.id} className="calendar-act"
      aria-labelledby={"calendar-title-" + booking.id}>
      <div className="calendar-act-title">
        <h2 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h2>
        <span className="booking-status">{booking.workflow.label}</span>
      </div>
      <dl className="calendar-facts">
        <div><dt>Start</dt><dd>{schedule?.start || pending}</dd></div>
        <div><dt>End</dt><dd>{schedule?.end || pending}{overnight && " (next day)"}</dd></div>
        <div><dt>Get-in</dt><dd>{schedule?.getIn || pending}</dd></div>
        <div><dt>Soundcheck</dt><dd>{schedule?.soundcheck === "No" ? "No" : schedule?.soundcheckTime
          ? schedule.soundcheckTime : schedule?.soundcheck === "Yes" ? "Yes · Time pending" : pending}</dd></div>
        <div><dt>Genre</dt><dd>{schedule?.genre || pending}</dd></div>
        <div>
          <dt>Musicians</dt>
          <dd>{booking.expectedMembers || "Count not provided"}
            {Boolean(musicians.length) && <> · {musicians.join(", ")}</>}
            {!musicians.length && " · No names registered"}
          </dd>
        </div>
        <div className="calendar-act-copy"><dt>Description</dt><dd>{booking.promotion?.bio || pending}</dd></div>
        <div className="calendar-act-copy"><dt>Special requests</dt><dd>{schedule?.requests || pending}</dd></div>
        {schedule?.technicalNotes && <div className="calendar-act-copy"><dt>Technical notes</dt><dd>{schedule.technicalNotes}</dd></div>}
      </dl>
      {booking.confirmedAt && !booking.cancelled && <p className="calendar-confirmed">
        Performance recorded{booking.confirmedBy && <> · {booking.confirmedBy}</>}
      </p>}
      <div className="calendar-act-action">
        <button type="button" className="action-primary" disabled={Boolean(reason)}
          aria-describedby={reason ? "calendar-reason-" + booking.id : undefined}
          onClick={(event) => onOpen(event.currentTarget)}>Confirm performance</button>
        {reason && <p id={"calendar-reason-" + booking.id}>{reason}</p>}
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
  const submitting = useRef(false);
  const [by, setBy] = useState(employee);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { canConfirmAsAgreed, reason } = calendarAttendance(booking, date);
  const members = booking.members.map((member) => ({
    ...member,
    attendanceLocked: Boolean(member.exceptionResolution ||
      (booking.artistFirst && booking.approvedVersion === booking.version)),
  }));
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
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
    if (!canConfirmAsAgreed) return;
    void submit({ by, note: "", members: members.map(({ id }) => ({ id, status: "played" })) });
  }
  return (
    <dialog ref={dialog} className="dialog calendar-dialog" aria-labelledby="calendar-confirm-title"
      onCancel={(event) => { event.preventDefault(); if (!submitting.current) onClose(); }}>
      <div className="dialog-inner">
        <button type="button" className="action-icon close" aria-label="Close confirmation"
          disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button>
        <h2 id="calendar-confirm-title">Confirm performance</h2>
        <p className="calendar-dialog-act">{booking.act}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {reason ? <p>{reason}</p> : <>
          {booking.confirmedAt && <p>Attendance was already recorded. Use the form below to record any changes.</p>}
          {!booking.confirmedAt && !canConfirmAsAgreed && <p>Use the form below to record what happened, including any lineup changes.</p>}
          <form onSubmit={confirm} className="calendar-confirm-form">
            <label>
              Employee name
              <input autoFocus name="by" autoComplete="name" minLength={2} maxLength={300} required
                value={by} onChange={(event) => { setBy(event.target.value); setError(""); }} />
            </label>
            {canConfirmAsAgreed && <button type="submit" className="action-primary" disabled={busy}
              >{busy ? "Saving…" : "Confirm performance"}</button>}
          </form>
          <div className="calendar-exceptions">
            <AttendanceEditor booking={{ ...booking, members }} busy={busy} by={by}
              onSave={(data) => { void submit(data); }} />
          </div>
        </>}
      </div>
    </dialog>
  );
}
