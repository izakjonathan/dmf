"use client";

import { showTimes } from "@/lib/calendar-view";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { calendarAttendance, calendarMemberAttendanceLocked, calendarClock, calendarDays, calendarSpotlight, type CalendarBooking, type CalendarCard, type CalendarAction } from "@/lib/calendar-view";
import { dateAttendancePlan } from "@/lib/bookings";
import type { WorkspaceView } from "@/lib/workspace-view";
import { money } from "@/lib/model";
import { AttendanceEditor, type AttendanceInput } from "./AttendanceEditor";
import { ShowFacts, ShowTiming, showNameSize } from "./ShowFacts";
import { WorkspaceIcon } from "./WorkspaceChrome";
import { ScheduledDayContent } from "./DayCard";
import DesktopCalendar from "./DesktopCalendar";
import CalmRunningOrder from "./CalmRunningOrder";

const employeeKey = "stagebook-employee";
export default function BookingCalendar({
  snapshot,
  accept,
  refresh,
  focusBooking,
  desktop = false,
  calm = false,
  onBack,
}: {
  snapshot: WorkspaceView & { checkedAt: number };
  accept: (view: WorkspaceView) => void;
  refresh: (force?: boolean) => Promise<void>;
  focusBooking?: string;
  desktop?: boolean;
  /** The new layout: the running order as a timeline of cards. */
  calm?: boolean;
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
  const [allPast, setAllPast] = useState(false);
  const sections = useMemo(() => [
    { id: "today", title: "Today", days: days.filter((day) => day.date === date) },
    { id: "upcoming", title: "Next up", days: days.filter((day) => day.date > date) },
    { id: "past", title: "Past shows", days: days.filter((day) => day.date && day.date < date) },
    { id: "undated", title: "Date not set", days: days.filter((day) => !day.date) },
  ], [days, date]);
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

  function getAction(booking: CalendarBooking): CalendarAction {
    const recorded = Boolean(booking.confirmedAt && !booking.cancelled);
    return {
      reason: calendarAttendance(booking, date).reason,
      title: recorded ? "Update attendance" : "Confirm performance",
      status: booking.workflow.action !== "confirm" || recorded ? booking.workflow : undefined,
    };
  }

  return (
    <section ref={root} className={desktop ? "desk-calendar" + (calm ? " calm-calendar" : "") : "calendar-page"} data-has-dates={days.length > 0 || undefined} aria-label="Calendar">
      {!desktop && <h1 className="sr-only">Calendar</h1>}
      {notice && <p className="banner calendar-notice" role="status">{notice}</p>}
      {focusBooking && !targetDay && <p role="status">That act isn’t available in the calendar.</p>}
      {desktop && calm ? <CalmRunningOrder days={days} today={date} targetDay={targetDay} key={focusBooking} onBack={onBack}
        onConfirm={(booking, button) => {
          openingButton.current = button;
          setNotice("");
          setDialogId(booking.id);
        }} onConfirmDate={(date, acts, button) => {
          openingButton.current = button;
          setNotice("");
          setDateReview({ date, acts });
        }} /> : desktop ? <DesktopCalendar days={days} today={date} targetDay={targetDay} key={focusBooking}
        onConfirm={(booking, button) => {
          openingButton.current = button;
          setNotice("");
          setDialogId(booking.id);
        }} onConfirmDate={(date, acts, button) => {
          openingButton.current = button;
          setNotice("");
          setDateReview({ date, acts });
        }} /> : <>
      {!days.length && <p className="calendar-empty">No acts are on the calendar yet.</p>}
      {sections[0].days.map((day) => <TonightView key={day.date} day={day} today={date} time={time} employee={employee}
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
        }} />)}
      {sections.slice(1).filter((section) => section.days.length).map((section) => (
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
              const bulk = dateAttendancePlan(day.acts, day.date, date);
              return (
                <details key={day.date} className="calendar-day" data-dated={Boolean(day.date)}
                  hidden={section.id === "past" && index > 2 && !allPast && targetDay?.date !== day.date}>
                  <summary className="calendar-day-title" id={"calendar-day-" + day.date}>
                    <ScheduledDayContent day={day} today={date} />
                  </summary>
                  {bulk.available && <div className="calendar-date-actions">
                    <button type="button" className="action-quiet"
                      onClick={(event) => {
                        openingButton.current = event.currentTarget;
                        setNotice("");
                        setDateReview({ date: day.date, acts: bulk.acts });
                      }}>Confirm this date</button>
                  </div>}
                  <div className="calendar-acts">
                    {day.acts.map((booking) => (
                      <CalendarAct booking={booking} key={booking.id} date={date} time={time} action={getAction(booking)} onOpen={(button) => {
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
      </>}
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

function CalendarAct({ booking, date, time, action, onOpen }: {
  booking: CalendarCard;
  date: string;
  time: string;
  action: CalendarAction;
  onOpen: (button: HTMLButtonElement) => void;
}) {
  const schedule = booking.performance;
  const { reason, title, status, attendanceLabel } = action;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const notes = [
    { label: "Set format", value: schedule?.sets && schedule.minutesPerSet ? `${schedule.sets} × ${schedule.minutesPerSet} min` : undefined },
    { label: "Special requests", value: schedule?.requests },
    { label: "Technical notes", value: schedule?.technicalNotes },
  ].filter((note) => note.value?.trim());
  const label = booking.cancelled ? "Cancelled" : booking.tentative ? "Not confirmed" : !booking.date ? "Date pending" : booking.date > date ? "Upcoming set"
    : booking.date < date ? "Past set" : calendarSpotlight([booking], time)?.label || "Today’s running order";
  return (
    <article id={"calendar-act-" + booking.id} className="calendar-act show-poster"
      aria-labelledby={"calendar-title-" + booking.id}>
      <header className="calendar-act-title">
        <p>{label}</p>
        <h3 id={"calendar-title-" + booking.id} tabIndex={-1}
          data-name-size={showNameSize(booking.act)}>{booking.act}</h3>
      </header>
      <ShowTiming show={showTimes(booking)} />
      <ShowFacts booking={booking} attendanceLabel={attendanceLabel} />
      <div className="calendar-lead-footer">
        {notes.length > 0 && <>
          <button type="button" className="calendar-details-toggle" aria-expanded={detailsOpen}
            aria-controls={"calendar-facts-" + booking.id} onClick={() => setDetailsOpen(!detailsOpen)}>
            Set notes <span className="calendar-chevron" aria-hidden="true" />
          </button>
        </>}
      </div>
      {notes.length > 0 && <div className="calendar-act-details" id={"calendar-facts-" + booking.id} hidden={!detailsOpen}>
        <dl className="calendar-act-facts">
          {notes.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>}
      <div className="calendar-act-controls show-action-row" data-has-action={!reason || undefined}>
        {!reason && <button type="button" className="action-primary"
          onClick={(event) => onOpen(event.currentTarget)}>{title}<WorkspaceIcon name="arrow" /></button>}
        {status && <span className="calendar-lead-status booking-status" data-action={status.action}>{status.label}</span>}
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

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

// Show night for staff: every act of the night in running order, with a one-tap check-off of who played.
type TicketSave = (booking: CalendarBooking, sold: number, by: string) => Promise<void>;

function TonightView({ day, today, time, employee, onSave, onTickets, onOpen }: {
  day: ReturnType<typeof calendarDays<CalendarBooking>>[number];
  today: string;
  time: string;
  employee: string;
  onSave: (booking: CalendarBooking, data: AttendanceInput) => Promise<void>;
  onTickets: TicketSave;
  onOpen: (booking: CalendarBooking, button: HTMLButtonElement) => void;
}) {
  // Tonight lists only booked acts; a pencilled act is not on tonight's running order.
  const active = day.acts.filter((act) => !act.cancelled && !act.tentative);
  const confirmed = active.filter((act) => act.confirmedAt).length;
  const live = calendarSpotlight(active, time);
  const [by, setBy] = useState(employee);
  useEffect(() => { if (!by && employee) setBy(employee); }, [employee, by]);
  const open = active.some((act) => !act.confirmedAt && calendarAttendance(act, today).canConfirmAsAgreed && act.members.length);
  return (
    <section className="tonight" aria-labelledby="tonight-title">
      <header className="tonight-head">
        <h2 id="tonight-title">Tonight</h2>
        <p>{longDay.format(new Date(day.date + "T12:00:00Z"))} · {active.length} {active.length === 1 ? "act" : "acts"} · {confirmed} confirmed</p>
      </header>
      {open && <label className="tonight-field tonight-by">
        Your name, for the attendance record
        <input autoComplete="name" minLength={2} maxLength={300} value={by} placeholder="Your name"
          onChange={(event) => setBy(event.target.value)} />
      </label>}
      <div className="tonight-acts">
        {day.acts.filter((booking) => !booking.tentative).map((booking) => <TonightAct key={booking.id} booking={booking} today={today}
          onStage={live?.label === "Scheduled now" && live.id === booking.id} by={by} onSave={onSave} onTickets={onTickets} onOpen={onOpen} />)}
      </div>
      {day.acts.some((booking) => booking.tentative && !booking.cancelled) &&
        <p className="tonight-meta">Not confirmed: {day.acts.filter((booking) => booking.tentative && !booking.cancelled).map((booking) => booking.act).join(", ")}</p>}
    </section>
  );
}

// Ticket sales for the Copenhagen grant report: the entrance income is the ticket price × tickets sold.
function TonightTickets({ booking, by, onTickets }: { booking: CalendarBooking; by: string; onTickets: TicketSave }) {
  const saved = booking.operations?.ticketsSold;
  const price = typeof booking.operations?.ticketPrice === "number" ? booking.operations.ticketPrice : undefined;
  const [sold, setSold] = useState(saved === undefined ? "" : String(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = Number(sold);
  const valid = sold !== "" && Number.isInteger(count) && count >= 0;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) { setError("Enter the number of tickets sold."); return; }
    setBusy(true);
    setError("");
    try { await onTickets(booking, count, by.trim()); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <form className="tonight-tickets" onSubmit={(event) => void submit(event)}>
    <label className="tonight-field">
      Tickets sold
      <input type="number" inputMode="numeric" min="0" max="1000000" step="1" value={sold} disabled={busy}
        onChange={(event) => { setSold(event.target.value); setError(""); }} />
    </label>
    <button className="action-quiet" disabled={busy || !valid || count === saved}>{busy ? "Saving…" : saved === undefined ? "Save" : "Update"}</button>
    <p className="tonight-meta">{price === undefined ? "No ticket price on the booking"
      : price === 0 ? "Free entry" : valid ? `Entrance income ${money(Math.round(price * count * 100))}` : `Ticket price ${money(Math.round(price * 100))}`}</p>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function TonightAct({ booking, today, onStage, by, onSave, onTickets, onOpen }: {
  booking: CalendarBooking;
  today: string;
  onStage: boolean;
  by: string;
  onSave: (booking: CalendarBooking, data: AttendanceInput) => Promise<void>;
  onTickets: TicketSave;
  onOpen: (booking: CalendarBooking, button: HTMLButtonElement) => void;
}) {
  const times = showTimes(booking);
  const schedule = booking.performance;
  const { reason, canConfirmAsAgreed } = calendarAttendance(booking, today);
  const members = booking.members.map((member) => ({ ...member, locked: calendarMemberAttendanceLocked(booking, member) }));
  const [played, setPlayed] = useState(() => new Set(members.map((member) => member.id)));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setError(""), [by]);
  const missing = members.length !== booking.expectedMembers;
  const exceptions = missing || played.size !== members.length;
  const meta = [times?.end ? "Until " + times.end : "", schedule ? `${schedule.sets} ${schedule.sets === 1 ? "set" : "sets"} of ${schedule.minutesPerSet} min` : "",
    `${booking.expectedMembers} ${booking.expectedMembers === 1 ? "musician" : "musicians"}`].filter(Boolean).join(" · ");
  const state = booking.cancelled ? "cancelled" : booking.confirmedAt ? "done" : onStage ? "live" : "open";

  if (booking.confirmedAt || booking.cancelled || !canConfirmAsAgreed || !members.length) {
    return (
      <article className="tonight-act" data-state={state} id={"calendar-act-" + booking.id} aria-labelledby={"calendar-title-" + booking.id}>
        <div className="tonight-line">
          <span className="tonight-time">{times?.start || "TBC"}</span>
          <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h3>
          {booking.confirmedAt && <span className="tonight-done"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" strokeWidth="2.6" /></svg>Confirmed</span>}
        </div>
        <p className="tonight-meta">{booking.cancelled ? "Cancelled" : reason || (members.length ? meta : "No musicians have registered yet. " + meta)}</p>
        {!reason && !booking.cancelled && <button type="button" className="action-quiet tonight-change"
          onClick={(event) => onOpen(booking, event.currentTarget)}>{booking.confirmedAt ? "Change attendance" : "Record attendance"}</button>}
        {booking.confirmedAt && !booking.cancelled && booking.date <= today &&
          <TonightTickets booking={booking} by={by} onTickets={onTickets} />}
      </article>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = by.trim();
    if (name.length < 2) { setError("Enter your name at the top so the venue knows who confirmed."); return; }
    if (exceptions && !note.trim()) { setError(missing ? "Note who played without registering." : "Say briefly why someone didn’t play."); return; }
    setBusy(true);
    setError("");
    try {
      await onSave(booking, { by: name, note: note.trim(), members: members.map((member) => ({
        id: member.id, status: member.locked ? member.attendance || null : played.has(member.id) ? "played" : "absent",
      })) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="tonight-act" data-state={state} id={"calendar-act-" + booking.id} aria-labelledby={"calendar-title-" + booking.id}>
      {onStage && <p className="tonight-live">On stage now</p>}
      <div className="tonight-line">
        <span className="tonight-time">{times?.start || "TBC"}</span>
        <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h3>
      </div>
      <p className="tonight-meta">{meta}</p>
      <form className="tonight-form" onSubmit={(event) => void submit(event)}>
        <fieldset>
          <legend>Who played?</legend>
          {members.map((member) => <label key={member.id} className="tonight-who">
            <input type="checkbox" checked={played.has(member.id)} disabled={busy || member.locked}
              onChange={(event) => {
                const next = new Set(played);
                if (event.target.checked) next.add(member.id); else next.delete(member.id);
                setPlayed(next);
                setError("");
              }} />
            {member.name}
          </label>)}
        </fieldset>
        {exceptions && <label className="tonight-field">
          {missing ? `Only ${members.length} of ${booking.expectedMembers} registered. Who else played?` : "What happened?"}
          <textarea rows={2} maxLength={2000} value={note} onChange={(event) => { setNote(event.target.value); setError(""); }} />
        </label>}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="action-primary tonight-confirm" disabled={busy}>
          {busy ? "Saving…" : played.size === members.length
            ? `Confirm ${members.length} ${members.length === 1 ? "musician" : "musicians"} played`
            : `Confirm ${played.size} of ${members.length} played`}
        </button>
      </form>
    </article>
  );
}
