"use client";

import { useEffect, useState, type FormEvent } from "react";
import { calendarAttendance, calendarMemberAttendanceLocked, calendarSpotlight, lastNight, nightOrder, showTimes, type CalendarBooking, type calendarDays, type VenueClock } from "@/lib/calendar-view";
import { dateAttendancePlan } from "@/lib/bookings";
import { bookingActionLabels, bookingDestination, contractGap, workflowLabel } from "@/lib/workflow-copy";
import { money } from "@/lib/model";
import type { AttendanceInput } from "./AttendanceEditor";
import { TickList } from "./TickList";
import { calmStatus } from "./CalmBookings";
import { RowDate, RowPicture, RowStatus, showWhen } from "./ShowRow";
import { PlainStatus } from "./ShowCard";
import { tonightHeadline } from "@/lib/headline";
import { NightStrip, nightName } from "./NightStrip";
import { ActStage } from "./ActStage";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";
import { bandPicture } from "@/lib/band-gradient";

type Day = ReturnType<typeof calendarDays<CalendarBooking>>[number];
type Open = (booking: CalendarBooking, button: HTMLButtonElement) => void;
type Save = (booking: CalendarBooking, data: AttendanceInput) => Promise<void>;
type SaveTickets = (booking: CalendarBooking, sold: number, by: string) => Promise<void>;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

const Chevron = () => <svg className="night-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;

/** The mobile Stagebook's first screen: tonight's acts with a one-tap check-off of who played, then the other nights. */
export default function CalmTonight({ days, today, time, employee, focusId, onSave, onTickets, onOpen, onConfirmDate, onNew }: {
  days: Day[];
  today: string;
  time: string;
  employee: string;
  focusId?: string;
  onSave: Save;
  onTickets: SaveTickets;
  onOpen: Open;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
  onNew: (date: string) => void;
}) {
  const now: VenueClock = { date: today, time };
  const [kept, setKept] = useState<string>();
  const late = lastNight(days, now, kept);
  const lateDate = late?.date;
  useEffect(() => { if (lateDate) setKept(lateDate); }, [lateDate]);
  const night = late ?? days.find((day) => day.date === today);
  const nightDate = night?.date ?? today;
  // Only booked acts are on tonight's running order; a pencilled act is named below it.
  const acts = (night?.acts ?? []).filter((act) => !act.tentative).sort((a, b) => nightOrder(a).localeCompare(nightOrder(b)));
  const pencilled = (night?.acts ?? []).filter((act) => act.tentative && !act.cancelled);
  const active = acts.filter((act) => !act.cancelled);
  const spot = late ? null : calendarSpotlight(active, time);
  const live = spot?.label === "Scheduled now" ? active.find((act) => act.id === spot.id) : undefined;
  const upcoming = days.filter((day) => day.date > nightDate);
  const past = days.filter((day) => day.date && day.date < nightDate).sort((a, b) => b.date.localeCompare(a.date));
  const undated = days.filter((day) => !day.date);
  const [by, setBy] = useState(employee);
  useEffect(() => { if (!by && employee) setBy(employee); }, [employee, by]);
  // The act to confirm next is open by itself; tapping another one takes over until something is saved.
  const [chosen, setChosen] = useState<string>();
  const next = active.find((act) => !act.confirmedAt);
  const openId = chosen ?? (acts.some((act) => act.id === focusId) ? focusId : live && !live.confirmedAt ? live.id : next?.id);
  const front = live ?? next ?? active[0];
  const [picked, setPicked] = useState("");
  const other = picked && picked !== nightDate ? picked : "";
  const shows = days.flatMap((day) => day.acts).filter((act) => !act.cancelled);
  const headline = tonightHeadline(active, 0, late ? "last night" : "tonight");

  return (
    <div className="calm-page calm-tonight">
      <header className="calm-head"><div><h1>{headline}</h1></div></header>
      <NightStrip shows={shows} today={today} picked={other || nightDate} onPick={setPicked} />
      {other ? <section className="night-other" aria-label={nightName(other)}>
        <h2>{nightName(other)}{shows.some((act) => act.date === other) ? "" : " is free"}</h2>
        {shows.filter((act) => act.date === other).map((act) => <article key={act.id} className="desk-card">
          <ActStage booking={act} note={act.tentative ? "Not confirmed" : workflowLabel(act.workflow)} />
          <a className="desk-soft" href={bookingDestination(act.id)}>Open booking</a>
        </article>)}
        {!shows.some((act) => act.date === other) && <button type="button" className="desk-soft" onClick={() => onNew(other)}>Book this night</button>}
      </section> : <>
      {acts.length > 0 && <ol className="night-acts" aria-label="Tonight’s acts">
        {/* One list, also when another act comes to the front, so what is typed on an act stays with it. */}
        {[...acts.filter((act) => act === front), ...acts.filter((act) => act !== front)].flatMap((booking, index) => [
          index === (front ? 1 : 0) && <li key="also" className="night-also"><h2>{front ? "Also tonight" : "Tonight"}</h2></li>,
          <TonightAct key={booking.id} booking={booking} now={now} live={live?.id === booking.id} by={by} onBy={setBy} front={booking === front}
            open={booking === front || openId === booking.id} onToggle={() => setChosen(openId === booking.id ? "" : booking.id)}
            onSave={async (act, data) => { await onSave(act, data); setChosen(undefined); }} onTickets={onTickets} onOpen={onOpen} />,
        ])}
      </ol>}
      {pencilled.length > 0 && <p className="night-note">Not confirmed: {pencilled.map((act) => act.act).join(", ")}</p>}
      </>}

      <Nights title="Coming up" days={upcoming} now={now} focusId={focusId} onOpen={onOpen} onConfirmDate={onConfirmDate} />
      <Nights title="Past shows" days={past} short={3} now={now} focusId={focusId} onOpen={onOpen} onConfirmDate={onConfirmDate} />
      <Nights title="Date not set" days={undated} now={now} focusId={focusId} onOpen={onOpen} onConfirmDate={onConfirmDate} />
    </div>
  );
}

function TonightAct({ booking, now, live, front, by, onBy, open, onToggle, onSave, onTickets, onOpen }: {
  booking: CalendarBooking;
  now: VenueClock;
  live: boolean;
  /** The act the night is at now: its picture is the top of the card, and it is always open. */
  front: boolean;
  by: string;
  onBy: (name: string) => void;
  open: boolean;
  onToggle: () => void;
  onSave: Save;
  onTickets: SaveTickets;
  onOpen: Open;
}) {
  const times = showTimes(booking);
  const schedule = booking.performance;
  const { reason, canConfirmAsAgreed } = calendarAttendance(booking, now);
  const members = booking.members.map((member) => ({ ...member, locked: calendarMemberAttendanceLocked(member) }));
  const [absent, setAbsent] = useState<ReadonlySet<string>>(new Set());
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setError(""), [by]);
  const playing = members.filter((member) => !absent.has(member.id)).length;
  const missing = members.length !== booking.expectedMembers;
  const exceptions = missing || playing !== members.length;
  const quick = !booking.confirmedAt && !booking.cancelled && canConfirmAsAgreed && members.length > 0;
  const bodyId = "night-body-" + booking.id;
  // An open contract is said here too, so that a tick never means more than it should.
  const gap = contractGap(booking);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = by.trim();
    if (name.length < 2) { setError("Enter your name, so the venue knows who confirmed."); return; }
    if (exceptions && !note.trim()) { setError(missing ? "Note who played without registering." : "Say briefly why someone didn’t play."); return; }
    setBusy(true);
    setError("");
    try {
      await onSave(booking, { by: name, note: note.trim(), members: members.map((member) => ({
        id: member.id, status: member.locked ? member.attendance || null : absent.has(member.id) ? "absent" : "played",
      })) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li id={"calendar-act-" + booking.id} className="night-act desk-card" data-front={front || undefined} data-open={open || undefined} data-cancelled={booking.cancelled || undefined}
      aria-labelledby={"calendar-title-" + booking.id}>
      {front ? <div className="today-stage night-stage">
        <BandPicture booking={booking} />
        <StageGlass picture={bandPicture(booking)} className="stage-when">{booking.confirmedAt ? "Played" : live ? "On stage now" : times?.start ? `On stage ${times.start}` : "Tonight"}</StageGlass>
        <StageGlass picture={bandPicture(booking)} className="stage-panel"><div>
          <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>{booking.act}</h3>
          <p>{[times?.start && (times.end ? `${times.start} to ${times.end}` : times.start), plural(booking.expectedMembers, "musician")].filter(Boolean).join(", ")}</p>
        </div></StageGlass>
      </div> : <h3 id={"calendar-title-" + booking.id} tabIndex={-1}>
        <button type="button" className="night-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <span className="lineup-time"><b>{times?.start ?? "TBC"}</b></span>
          <span className="row-what"><strong>{booking.act}</strong>
            <small>{booking.cancelled ? "Cancelled" : [times?.end && `to ${times.end}`, plural(booking.expectedMembers, "musician")].filter(Boolean).join(", ")}</small>
            {!booking.cancelled && (gap ? <PlainStatus kind={gap.venue ? "problem" : "wait"}>{booking.confirmedAt ? `Played, ${gap.text.toLowerCase()}` : gap.text}</PlainStatus>
              : booking.confirmedAt ? <PlainStatus kind="done">Played</PlainStatus> : null)}</span>
          <Chevron />
        </button>
      </h3>}
      <div id={bodyId} className="night-body" hidden={!open}>
        {gap && <div className="night-gap">
          {front && <RowStatus kind={gap.venue ? "problem" : "wait"}>{gap.text}</RowStatus>}
          {/* One solid button at a time: while the act can be confirmed, that is the one. */}
          <a className={gap.venue && !quick ? "calm-primary" : "desk-soft"} href={bookingDestination(booking.id, gap.action === "sign" ? "sign" : "none")}>
            {gap.action === "none" ? "Open booking" : bookingActionLabels[gap.action]}</a>
        </div>}
        {quick ? <form onSubmit={(event) => void submit(event)}>
          <TickList legend="Who played?" people={members} disabled={busy}
            picked={new Set(members.filter((member) => !absent.has(member.id)).map((member) => member.id))}
            onChange={(picked) => {
              setAbsent(new Set(members.filter((member) => !picked.has(member.id)).map((member) => member.id)));
              setError("");
            }} />
          {exceptions && <label className="night-field">
            {missing ? `Only ${members.length} of ${booking.expectedMembers} registered. Who else played?` : "What happened?"}
            <textarea rows={2} maxLength={2000} value={note} onChange={(event) => { setNote(event.target.value); setError(""); }} />
          </label>}
          {open && <label className="night-field">Your name, for the attendance record
            <input autoComplete="name" minLength={2} maxLength={300} value={by} placeholder="Your name" onChange={(event) => onBy(event.target.value)} />
          </label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="calm-primary" disabled={busy}>
            {busy ? "Saving…" : playing === members.length ? `Confirm ${plural(members.length, "musician")} played` : `Confirm ${playing} of ${members.length} played`}
          </button>
        </form> : <>
          {!booking.cancelled && (reason || !members.length) && <p className="night-note">{reason || "No musicians have registered yet."}</p>}
          {booking.confirmedAt && !booking.cancelled && booking.date <= now.date && <Tickets booking={booking} by={by} onTickets={onTickets} />}
          {!reason && !booking.cancelled && <button type="button" className="desk-soft" onClick={(event) => onOpen(booking, event.currentTarget)}>
            {booking.confirmedAt ? "Change attendance" : "Record attendance"}</button>}
        </>}
        <Facts booking={booking} />
      </div>
    </li>
  );
}

/** Ticket sales for the Copenhagen grant report: the entrance income is the ticket price × tickets sold. */
function Tickets({ booking, by, onTickets }: { booking: CalendarBooking; by: string; onTickets: SaveTickets }) {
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
  return <form className="night-tickets" onSubmit={(event) => void submit(event)}>
    <label className="night-field">Tickets sold
      <input type="number" inputMode="numeric" min="0" max="1000000" step="1" value={sold} disabled={busy}
        onChange={(event) => { setSold(event.target.value); setError(""); }} />
    </label>
    <button className="desk-soft" disabled={busy || !valid || count === saved}>{busy ? "Saving…" : saved === undefined ? "Save" : "Update"}</button>
    <p className="night-note">{price === undefined ? "No ticket price on the booking"
      : price === 0 ? "Free entry" : valid ? `Entrance income ${money(Math.round(price * count * 100))}` : `Ticket price ${money(Math.round(price * 100))}`}</p>
    {error && <p className="error" role="alert">{error}</p>}
  </form>;
}

function Facts({ booking }: { booking: CalendarBooking }) {
  const schedule = booking.performance;
  const facts = [["Sets", schedule && `${schedule.sets} × ${schedule.minutesPerSet} min`], ["Special requests", schedule?.requests], ["Technical notes", schedule?.technicalNotes], ["Genre", schedule?.genre], ["About", booking.promotion?.bio]]
    .filter(([, value]) => value?.trim());
  return facts.length ? <dl className="night-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
}

function Nights({ title, days, now, short, focusId, onOpen, onConfirmDate }: {
  title: string;
  days: Day[];
  now: VenueClock;
  /** Show this many until the rest is asked for. */
  short?: number;
  focusId?: string;
  onOpen: Open;
  onConfirmDate: (day: string, acts: CalendarBooking[], button: HTMLButtonElement) => void;
}) {
  const [all, setAll] = useState(false);
  if (!days.length) return null;
  const shown = short && !all ? days.filter((day, index) => index < short || day.acts.some((act) => act.id === focusId)) : days;
  const status = calmStatus(shown.flatMap((day) => day.acts));
  const headingId = "nights-" + title.replace(/\W+/g, "-");
  return (
    <section className="night-list desk-card" aria-labelledby={headingId}>
      <header><h2 id={headingId}>{title} <span>{days.length}</span></h2>
        {short && days.length > short && <button type="button" className="night-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all"}</button>}</header>
      {shown.map((day) => {
        const plan = dateAttendancePlan(day.acts, day.date, now);
        // Acts that can be recorded together share one button. Only an act that needs a closer look gets its own.
        const together = plan.available && plan.acts.length > 1;
        return <div className="night-day" key={day.date || "undated"} id={"calendar-day-" + day.date} tabIndex={-1}>
          <RowDate date={day.date} today={now.date} />
          <div>
            <ul>{day.acts.map((booking) => {
              // The booking has everything about the act. Only what the night itself still needs is done from here.
              const record = !booking.confirmedAt && !booking.cancelled && !calendarAttendance(booking, now).reason && !(together && plan.acts.some((act) => act.id === booking.id));
              const { kind, text } = status.get(booking.id)!;
              return <li id={"calendar-act-" + booking.id} key={booking.id}>
                <a id={"calendar-title-" + booking.id} className="night-show" href={bookingDestination(booking.id)} data-cancelled={booking.cancelled || undefined}>
                  <span className="row-what"><strong>{booking.act}</strong><small>{showWhen(booking.date, showTimes(booking), now.date)}</small>
                    <PlainStatus kind={kind}>{text}</PlainStatus></span>
                  <RowPicture booking={booking} />
                </a>
                {record && <button type="button" className="desk-soft night-record" aria-label={"Record who played: " + booking.act}
                  onClick={(event) => onOpen(booking, event.currentTarget)}>Record who played</button>}
              </li>;
            })}</ul>
            {together && <button type="button" className="desk-soft night-record" aria-label={`Record the night: ${nightName(day.date)}`}
              onClick={(event) => onConfirmDate(day.date, plan.acts, event.currentTarget)}>Record the night</button>}
          </div>
        </div>;
      })}
    </section>
  );
}
