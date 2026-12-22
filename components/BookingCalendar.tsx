"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { calendarAttendance, calendarMemberAttendanceLocked, calendarClock, calendarDays, type CalendarBooking } from "@/lib/calendar-view";
import type { WorkspaceView } from "@/lib/workspace-view";
import { AttendanceEditor, type AttendanceInput } from "./AttendanceEditor";
import { WorkspaceIcon } from "./WorkspaceChrome";
import CalmRunningOrder from "./CalmRunningOrder";
import CalmTonight from "./CalmTonight";

const employeeKey = "stagebook-employee";
export default function BookingCalendar({
  snapshot,
  accept,
  refresh,
  focusBooking,
  desktop = false,
  onBack,
}: {
  snapshot: WorkspaceView & { checkedAt: number };
  accept: (view: WorkspaceView) => void;
  refresh: (force?: boolean) => Promise<void>;
  focusBooking?: string;
  /** The Control center's running order. Without it, the mobile Stagebook's Tonight screen. */
  desktop?: boolean;
  onBack?: () => void;
}) {
  const [employee, setEmployee] = useState("");
  useEffect(() => {
    try { setEmployee(sessionStorage.getItem(employeeKey) || ""); } catch { /* Optional convenience. */ }
  }, []);
  async function save(payload: object, by: string) {
    const result = await fetch("/api/bookings?desk=1", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const incoming = await result.json();
    if (!result.ok) throw Error(incoming.error || "Could not record this performance. Try again.");
    if (incoming.workspace && incoming.bookings) accept(incoming);
    else {
      try { await refresh(true); } catch { /* The mutation succeeded; do not invite a second confirmation. */ }
    }
    try { sessionStorage.setItem(employeeKey, by); } catch { /* Only convenience. */ }
    setEmployee(by);
  }
  const bookings = snapshot.bookings;
  const [{ date, time }, setClock] = useState(() => calendarClock());
  const days = useMemo(() => calendarDays(bookings, date), [bookings, date]);
  const targetDay = useMemo(() => focusBooking ? days.find((day) => day.acts.some((act) => act.id === focusBooking)) : undefined, [days, focusBooking]);
  const root = useRef<HTMLElement>(null);
  const handledFocus = useRef("");
  const openingButton = useRef<HTMLButtonElement>(null);
  const [dialogId, setDialogId] = useState("");
  const [dateReview, setDateReview] = useState<{ date: string; acts: CalendarBooking[] } | null>(null);
  const [notice, setNotice] = useState("");
  const current = bookings.find((booking) => booking.id === dialogId);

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
    if (!focusAct(focusBooking)) return;
    handledFocus.current = focusBooking;
    const target = targetDay.acts.find((act) => act.id === focusBooking);
    if (location.hash === "#confirm-performance" && target && !calendarAttendance(target, date).reason) {
      openingButton.current = null;
      setNotice("");
      setDialogId(target.id);
    }
  }, [focusBooking, targetDay, date]);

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
    setDateReview(null);
    requestAnimationFrame(() => {
      if (openingButton.current?.isConnected) openingButton.current.focus({ preventScroll: true });
      else document.getElementById(dateReview ? "calendar-day-" + dateReview.date : "calendar-title-" + dialogId)
        ?.focus({ preventScroll: true });
    });
  }
  function done(message: string) {
    setNotice(message);
    close();
  }

  return (
    <section ref={root} className="desk-calendar calm-calendar" aria-label="Calendar">
      {notice && <p className="banner calendar-notice" role="status">{notice}</p>}
      {focusBooking && !targetDay && <p role="status">That act isn’t available in the calendar.</p>}
      {desktop ? <CalmRunningOrder days={days} today={date} targetDay={targetDay} key={focusBooking} onBack={onBack}
        onConfirm={(booking, button) => {
          openingButton.current = button;
          setNotice("");
          setDialogId(booking.id);
        }} onConfirmDate={(date, acts, button) => {
          openingButton.current = button;
          setNotice("");
          setDateReview({ date, acts });
        }} /> : <CalmTonight days={days} today={date} time={time} employee={employee} focusId={focusBooking}
          onSave={async (booking, data) => {
            await save({ action: "attendance", id: booking.id, data }, data.by);
            setNotice("Performance recorded for " + booking.act + ".");
          }}
          onTickets={async (booking, sold, by) => {
            await save({ action: "ticketSales", id: booking.id, data: { sold } }, by);
            setNotice("Ticket sales saved for " + booking.act + ".");
          }}
          onOpen={(booking, button) => {
            openingButton.current = button;
            setNotice("");
            setDialogId(booking.id);
          }} onConfirmDate={(date, acts, button) => {
            openingButton.current = button;
            setNotice("");
            setDateReview({ date, acts });
          }} />}
      {current && <ConfirmationDialog key={current.id} booking={current} date={date} employee={employee}
        onClose={close} onSave={async (data) => {
          await save({ action: "attendance", id: current.id, data }, data.by);
          done("Performance recorded for " + current.act + ".");
        }} />}
      {dateReview && <DateConfirmation key={dateReview.date} day={dateReview.date}
        acts={dateReview.acts} employee={employee} onClose={close} onSave={async (by) => {
          const acts = dateReview.acts.map(({ id, version, members }) => ({
            id, version, members: members.map((member) => member.id),
          }));
          await save({ action: "attendanceDate", data: { date: dateReview.date, by, acts, asAgreed: true } }, by);
          done(dateReview.acts.length === 1 ? "Performance recorded." :
            `Performances recorded for ${dateReview.acts.length} acts.`);
        }} />}
    </section>
  );
}

function ConfirmationDialog({ booking, date, employee, onSave, onClose }: {
  booking: CalendarBooking;
  date: string;
  employee: string;
  onSave: (data: AttendanceInput) => Promise<void>;
  onClose: () => void;
}) {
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
    attendanceLocked: calendarMemberAttendanceLocked(booking, member),
  }));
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
    <CalendarDialog title={dialogTitle} act={booking.act} busy={busy} error={error} onClose={onClose}>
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
    </CalendarDialog>
  );
}

function DateConfirmation({ day, acts, employee, onSave, onClose }: {
  day: string;
  acts: readonly CalendarBooking[];
  employee: string;
  onSave: (by: string) => Promise<void>;
  onClose: () => void;
}) {
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const fields = new FormData(event.currentTarget);
    const by = String(fields.get("by") || "").trim();
    if (by.length < 2) {
      setError("Enter the name of the employee confirming the date.");
      return;
    }
    if (!fields.has("asAgreed")) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await onSave(by);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const label = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(day + "T12:00:00Z"));
  return <CalendarDialog title="Confirm this date" act={label} busy={busy} error={error} onClose={onClose}>
    <form className="calendar-confirm-form" onSubmit={(event) => { void submit(event); }}>
      <p>Confirm the remaining {acts.length === 1 ? "act" : `${acts.length} acts`}:</p>
      <ul className="calendar-confirm-acts">{acts.map((booking) => <li key={booking.id}>{booking.act}</li>)}</ul>
      <label>Employee name
        <input name="by" autoComplete="name" minLength={2} maxLength={300} defaultValue={employee}
          required disabled={busy} />
      </label>
      <label className="calendar-date-attestation">
        <input type="checkbox" name="asAgreed" required disabled={busy} />
        {acts.length === 1 ? "The act performed as agreed" : "All listed acts performed as agreed"}
      </label>
      <div className="calendar-dialog-actions">
        <button type="submit" className="action-primary" disabled={busy}>{busy ? "Saving…" : "Confirm this date"}</button>
      </div>
    </form>
  </CalendarDialog>;
}

function CalendarDialog({ title, act, busy, error, onClose, children }: {
  title: string; act: string; busy: boolean; error: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => { heading.current?.focus(); }, [title]);
  return (
    <dialog ref={dialog} className="dialog calendar-dialog show-dialog" aria-labelledby="calendar-confirm-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <div className="dialog-inner">
        <button type="button" className="action-icon close" aria-label="Close confirmation"
          disabled={busy} onClick={onClose}><WorkspaceIcon name="close" /></button>
        <header className="calendar-dialog-heading show-dialog-heading">
          <h2 ref={heading} tabIndex={-1} autoFocus id="calendar-confirm-title">{title}</h2>
          <p className="calendar-dialog-act">{act}</p>
        </header>
        {error && <p className="error" role="alert">{error}</p>}
        {children}
      </div>
    </dialog>
  );
}
