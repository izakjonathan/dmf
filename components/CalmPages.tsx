"use client";

import { bookingSteps } from "@/lib/booking-steps";
import { bookingDestination, contractGap } from "@/lib/workflow-copy";
import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { useState, type CSSProperties, type ReactNode } from "react";
import { calendarClock, nightOrder, performanceStarted, showTimes } from "@/lib/calendar-view";
import { money, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { countWord, tonightHeadline } from "@/lib/headline";
import { chevron, calmStatus, startBookingOn, StatusMark } from "./CalmBookings";
import { NightStrip, nightName } from "./NightStrip";
import { Amount } from "./CalmMotion";
import { bandPicture } from "@/lib/band-gradient";
import { monthCells } from "@/lib/month";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";
import type { View } from "./BookingParts";

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const noon = (value: string) => new Date(value + "T12:00:00Z");
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const longDay = fmt({ weekday: "long", day: "numeric", month: "long" });
const shortDay = fmt({ weekday: "short", day: "numeric", month: "short" });
const monthTitle = fmt({ month: "long", year: "numeric" });
const monthOnly = fmt({ month: "long" });
const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");
const waitingForPayment = (member: View["members"][number]) =>
  !["Paid", "Cancelled", "Ready to pay", "Artist absent", "Exception resolved"].includes(member.status);

const byNight = (a: View, b: View) => nightOrder(a).localeCompare(nightOrder(b));

type Snapshot = WorkspaceView & { checkedAt: number };

/** What was paid out in one month, given as yyyy-mm. */
const paidIn = (payments: Snapshot["workspace"]["payments"], month: string) =>
  payments.filter((payment) => !payment.voidReason && payment.paidOn.startsWith(month))
    .reduce((sum, payment) => sum + (payment.kind === "Refund" ? -payment.amount : payment.amount), 0);

const ofTotal = (count: number, total: number) => total ? `${count} of ${total}` : String(count);
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Where each act of a night sits on a line of hours, in quarters. Nothing when the acts can't share one line. */
function nightLine(acts: readonly View[]) {
  const times = acts.map((act) => {
    const show = showTimes(act);
    if (!show?.start || !show.end) return null;
    // Before six in the morning still belongs to the night before.
    const from = minutes(show.start) + (minutes(show.start) < 360 ? 1440 : 0), end = minutes(show.end);
    return { from, to: end <= from % 1440 || from >= 1440 ? end + 1440 : end };
  });
  if (!times.length || times.some((time) => !time)) return null;
  const known = times as { from: number; to: number }[];
  const first = Math.floor(Math.min(...known.map((time) => time.from)) / 60) - 1;
  const hours = Math.max(5, Math.ceil(Math.max(...known.map((time) => time.to)) / 60) + 1 - first);
  if (hours > 8) return null;
  // An act needs about 270 of the 1344 pixels for its words and buttons.
  const least = Math.ceil(0.21 * hours * 4);
  const places = known.map(({ from, to }) => ({ start: Math.round((from - first * 60) / 15) + 1, span: Math.max(Math.round((to - from) / 15), least) }));
  const fits = places.every((place, index) => (index === 0 || place.start >= places[index - 1].start + places[index - 1].span) && place.start + place.span <= hours * 4 + 1);
  return fits ? { hours: Array.from({ length: hours }, (_, index) => String((first + index) % 24).padStart(2, "0") + ":00"), places } : null;
}

/** Today: the job as the title, the next two weeks, the chosen night on its line of hours, then the rest. */
export function CalmToday({ snapshot, renderAction, describe, onOpen, onPayments, onRunningOrder, onCalendar, onNew }: {
  snapshot: Snapshot;
  /** The button that does the next step for a booking, or null when the step needs the booking open. */
  renderAction: (booking: View) => ReactNode;
  /** One sentence saying what is needed. */
  describe: (booking: View) => string;
  onOpen: (id: string) => void;
  onPayments: () => void;
  onRunningOrder: () => void;
  onCalendar: () => void;
  onNew: () => void;
}) {
  const day = today();
  const [night, setNight] = useState(day);
  const bookings = snapshot.bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived);
  const status = calmStatus(bookings);
  const byDate = (a: View, b: View) => a.date.localeCompare(b.date) || nightOrder(a).localeCompare(nightOrder(b));
  const acts = bookings.filter((booking) => booking.date === night).sort(byNight);
  const line = nightLine(acts);
  const ready = bookings.flatMap((booking) => booking.members.filter((member) => member.status === "Ready to pay"));
  const readyAmount = ready.reduce((sum, member) => sum + member.amount, 0);
  const paid = paidIn(snapshot.workspace.payments, day.slice(0, 7));
  const needs = bookings.filter((booking) => booking.date !== night && ["you", "problem"].includes(status.get(booking.id)!.kind)).sort(byDate);
  const next = bookings.filter((booking) => isDay(booking.date) && booking.date > day && booking.date !== night && !needs.includes(booking)).sort(byDate).slice(0, 5);
  const allNeeds = bookings.filter((booking) => ["you", "problem"].includes(status.get(booking.id)!.kind)).length;
  const { title, note } = tonightHeadline(bookings.filter((booking) => booking.date === day), allNeeds);
  const contract = (booking: View) => {
    const { kind, text } = status.get(booking.id)!, { signed, needed } = bookingSteps(booking);
    const gap = booking.confirmedAt && contractGap(booking);
    if (gap) return { text: gap.text, you: gap.venue };
    if (kind === "you" || kind === "problem") return { text, you: true };
    return { text: booking.tentative ? "After you confirm" : booking.members.length ? `${ofTotal(signed, needed)} signed` : "After they join", you: false };
  };
  const row = (booking: View, action: ReactNode) => {
    const { text, kind } = status.get(booking.id)!;
    return <li key={booking.id}>
      <span className="ledger-day"><b>{isDay(booking.date) ? fmt({ weekday: "short", day: "numeric" }).format(noon(booking.date)) : "No date"}</b><small>{showTimes(booking)?.start}</small></span>
      <button type="button" className="ledger-act" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>{booking.act}<small data-kind={kind}>{action ? describe(booking) || text : text}</small></button>
      {action}
    </li>;
  };

  return (
    <section className="calm-page calm-today" aria-labelledby="calm-today-title">
      <header className="calm-head">
        <div><h1 id="calm-today-title">{title}</h1>{note && <p>{note}</p>}</div>
        <div className="head-tools">
          <button type="button" className="desk-soft" onClick={onRunningOrder}>Running order</button>
          <button type="button" className="desk-soft" onClick={onCalendar}>Calendar</button>
        </div>
      </header>
      <NightStrip shows={bookings} today={day} picked={night} onPick={setNight} />

      <section className="night-line" aria-label={night === day ? "Tonight" : nightName(night)} data-line={line ? true : undefined}
        style={line ? { "--hours": line.hours.length } as CSSProperties : undefined}>
        {night !== day && acts.length > 0 && <h2>{nightName(night)}</h2>}
        {acts.length ? <>
          {line && <ol className="line-hours" aria-hidden="true">{line.hours.map((hour) => <li key={hour}>{hour}</li>)}</ol>}
          <ol className="line-acts">
            {acts.map((booking, index) => {
              const times = showTimes(booking), { total, states } = bookingSteps(booking), agreed = contract(booking), place = line?.places[index];
              return <li key={booking.id} style={place && { "--from": place.start, "--span": place.span } as CSSProperties}>
                <div className="line-picture"><BandPicture booking={booking} /></div>
                <div><p className="line-time">{times?.start ? times.end ? `${times.start} to ${times.end}` : times.start : "Time to be agreed"}</p><h3>{booking.act}</h3></div>
                <dl>
                  <div><dt>Musicians</dt><dd>{booking.members.length ? ofTotal(booking.members.length, booking.expectedMembers) + " joined" : "Not joined yet"}</dd></div>
                  <div><dt>Contract</dt><dd data-you={agreed.you || undefined}>{agreed.text}</dd></div>
                  <div><dt>Fees</dt><dd>{total > 0 ? money(total) + (states[3] === "done" ? " paid" : "") : "No fee yet"}</dd></div>
                </dl>
                <div className="line-actions">{renderAction(booking)}
                  <button type="button" className="desk-soft" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>Open booking</button></div>
              </li>;
            })}
          </ol>
        </> : <div className="line-free">
          <h2>{night === day ? "Nothing is booked tonight" : `${nightName(night)} is free`}</h2>
          <button type="button" className="desk-soft" onClick={() => { startBookingOn(night); onNew(); }}>Book this night</button>
        </div>}
      </section>

      <div className="today-rest">
        <div>
          {needs.length > 0 && <section aria-labelledby="calm-needs"><h2 id="calm-needs">Also needs you</h2><ul className="ledger-list">{needs.map((booking) => row(booking, renderAction(booking)))}</ul></section>}
          <section aria-labelledby="calm-week"><h2 id="calm-week">Next shows</h2>
            {next.length ? <ul className="ledger-list">{next.map((booking) => row(booking, null))}</ul> : <p className="today-none">No other shows are booked.</p>}</section>
        </div>
        <section aria-labelledby="calm-money">
          <h2 id="calm-money">Payments</h2>
          <p>{ready.length ? <><b>{money(readyAmount)}</b> is ready to pay to {countWord(ready.length).toLowerCase()} {ready.length === 1 ? "musician" : "musicians"}.</> : "Nothing to pay right now."}</p>
          <p>{money(paid)} paid in {monthOnly.format(noon(day))}.</p>
          <button type="button" className="desk-soft" onClick={onPayments}>See payments</button>
        </section>
      </div>
    </section>
  );
}

/** The calendar in the new layout: a month of days, each show a coloured block. */
export function CalmMonth({ bookings, onOpen, onRunningOrder }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  /** Not on a phone, where Tonight does that job. */
  onRunningOrder?: () => void;
}) {
  const day = today();
  const [{ offset, direction }, setMonth] = useState<{ offset: number; direction?: "forward" | "back" }>({ offset: 0 });
  function moveMonth(delta: -1 | 0 | 1) {
    setMonth((month) => {
      const offset = delta === 0 ? 0 : month.offset + delta;
      return { offset, direction: offset > month.offset ? "forward" : "back" };
    });
  }
  const base = noon(day.slice(0, 7) + "-01");
  base.setUTCMonth(base.getUTCMonth() + offset);
  const first = base;
  const cells = monthCells(base.toISOString().slice(0, 7));
  const visible = bookings.filter((booking) => !booking.retentionArchived);
  const status = calmStatus(visible);
  const byDay = new Map<string, View[]>();
  for (const booking of visible.toSorted(byNight)) {
    if (!isDay(booking.date)) continue;
    byDay.set(booking.date, [...(byDay.get(booking.date) ?? []), booking]);
  }
  const monthKey = first.toISOString().slice(0, 7);
  const agenda = [...byDay.entries()].filter(([date]) => date.startsWith(monthKey)).sort(([a], [b]) => a.localeCompare(b));
  const pending = visible.filter((booking) => !isDay(booking.date) && !booking.cancelled);
  const kinds = (["you", "problem", "wait", "pencil", "done"] as const).map((kind) => ({ kind,
    count: agenda.reduce((sum, [, items]) => sum + items.filter((booking) => !booking.cancelled && status.get(booking.id)!.kind === kind).length, 0) }));
  // The show in front: the next one in the month on screen, or its first one when the month is over.
  const live = agenda.flatMap(([, items]) => items).filter((booking) => !booking.cancelled);
  const featured = live.find((booking) => booking.date >= day) ?? live[0];
  const block = (booking: View) => {
    const { kind, text } = status.get(booking.id)!;
    const start = showTimes(booking)?.start;
    return <button key={booking.id} type="button" className="month-show" data-kind={kind} data-cancelled={booking.cancelled || undefined}
      title={booking.act + ", " + text} onClick={() => onOpen(booking.id)}>
      <StatusMark kind={kind} />
      <span><b>{booking.act}</b>{start && <small>{start}</small>}<span className="sr-only">, {text}</span></span>
    </button>;
  };
  const row = (booking: View) => {
    const { kind, text } = status.get(booking.id)!;
    const dated = isDay(booking.date);
    return <li key={booking.id}><button type="button" className="board-row" data-cancelled={booking.cancelled || undefined} onClick={() => onOpen(booking.id)}>
      <span className="row-date" data-today={booking.date === day || undefined}>
        <b>{dated ? Number(booking.date.slice(8)) : "?"}</b>
        <small>{booking.date === day ? "Tonight" : dated ? fmt({ weekday: "short" }).format(noon(booking.date)) : "No date"}</small>
      </span>
      <span className="row-what"><strong>{booking.act}</strong><small>{showTimes(booking)?.start ?? "Time to be agreed"}</small></span>
      <span className="desk-pill" data-kind={kind}><StatusMark kind={kind} />{text}</span>
    </button></li>;
  };

  return (
    <section className="calm-page calm-month" aria-labelledby="calm-month-title">
      <header className="calm-head">
        <div>
          <h1 id="calm-month-title" key={monthKey} data-calm-month-motion={direction}>{monthTitle.format(first)}</h1>
          <p className="sr-only" aria-live="polite">{monthTitle.format(first)}</p>
        </div>
        <div className="head-tools">
          <div className="month-step">
            <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}>{chevron("left")}</button>
            <button type="button" onClick={() => moveMonth(0)} disabled={offset === 0}>This month</button>
            <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}>{chevron("right")}</button>
          </div>
          {onRunningOrder && <button type="button" className="desk-soft" onClick={onRunningOrder}>Running order</button>}
        </div>
      </header>
      <div className="month-split" key={monthKey} data-calm-month-motion={direction}>
      <div className="month-card desk-card" role="table" aria-labelledby="calm-month-title">
        <div className="month-week month-names" role="row">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name} role="columnheader">{name}</span>)}
        </div>
        {Array.from({ length: cells.length / 7 }, (_, week) => <div key={week} className="month-week" role="row">
          {cells.slice(week * 7, week * 7 + 7).map((cell) => <div key={cell.iso} role="cell" className="month-day"
            data-out={!cell.inMonth || undefined} data-today={cell.iso === day || undefined} data-past={cell.iso < day || undefined}>
            <time dateTime={cell.iso} aria-current={cell.iso === day ? "date" : undefined}>
              <span aria-hidden="true">{cell.n}</span><span className="sr-only">{longDay.format(noon(cell.iso))}</span>
            </time>
            {(byDay.get(cell.iso) ?? []).map(block)}
          </div>)}
        </div>)}
      </div>
      <div className="month-list desk-card">
        {agenda.length ? <ul aria-label={"Shows in " + monthTitle.format(first)}>{agenda.flatMap(([, items]) => items.map(row))}</ul>
          : <p className="today-none">No shows this month.</p>}
      </div>
      <div className="month-side">
        <article className="today-stage" aria-labelledby="month-stage-title">
          <BandPicture booking={featured} />
          {featured && <StageGlass picture={bandPicture(featured)} className="stage-when">{featured.date === day ? "Tonight" : shortDay.format(noon(featured.date))}
            {showTimes(featured)?.start && `, ${showTimes(featured)!.start}`}</StageGlass>}
          <StageGlass picture={featured && bandPicture(featured)} className="stage-panel">
            <div>
              <h2 id="month-stage-title">{featured ? featured.act : "No shows yet"}</h2>
              <p>{featured ? status.get(featured.id)!.text : `Nothing is booked in ${monthOnly.format(first)}.`}</p>
            </div>
            {featured && <div className="stage-actions"><button type="button" className="calm-primary" onClick={() => onOpen(featured.id)}>Open booking</button></div>}
          </StageGlass>
        </article>
        <section className="month-key desk-card" aria-labelledby="month-key-title">
          <h2 id="month-key-title">In {monthOnly.format(first)}</h2>
          <ul>{kinds.map(({ kind, count }) => <li key={kind} data-none={!count || undefined}><StatusMark kind={kind} />
            <span>{{ you: "Needs you", problem: "Problem", wait: "Waiting", pencil: "Not confirmed", done: "Done" }[kind]}</span><b>{count}</b></li>)}</ul>
        </section>
      </div>
      </div>
      {pending.length > 0 && <section className="month-pending desk-card" aria-labelledby="calm-pending">
        <h2 id="calm-pending">Date to be agreed <span>{pending.length}</span></h2>
        <ul>{pending.map(row)}</ul>
      </section>}
    </section>
  );
}

/** Payments: who to pay, one button each, and what holds the rest up. */
export function CalmPayments({ bookings, payments, busy, onRecord, instructions, dialog }: {
  bookings: readonly View[];
  payments: Snapshot["workspace"]["payments"];
  busy: boolean;
  /** Records the picked fees as paid; resolves true when saved. */
  onRecord: (members: { bookingId: string; memberId: string }[], fields: { paidOn: string; reference: string; by: string }) => Promise<boolean>;
  /** Bank details for one booking's picked musicians. */
  instructions: (booking: View, members: View["members"], onMissing: (names: string[]) => void) => React.ReactNode;
  /** Wraps the record form in the layout's dialog. */
  dialog: (content: React.ReactNode, close: () => void) => React.ReactNode;
}) {
  const day = today();
  const active = bookings.filter((booking) => !booking.retentionArchived && !booking.cancelled);
  const ready = active.filter((booking) => booking.members.some((member) => member.status === "Ready to pay"))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  const waiting = active.filter((booking) => booking.members.some(waitingForPayment) &&
    booking.workflow.label !== "Complete").sort((a, b) => a.date.localeCompare(b.date));
  const amounts = new Map(ready.flatMap((booking) => booking.members.filter((member) => member.status === "Ready to pay")
    .map((member) => [booking.id + ":" + member.id, member.amount] as const)));
  const all = [...amounts.keys()];
  const [recording, setRecording] = useState<Map<string, number> | null>(null);
  // Musicians without bank details, per booking, so the warning can stand right above the Save button.
  const [missing, setMissing] = useState<Record<string, string[]>>({});
  const record = (keys: string[]) => { setMissing({}); setRecording(new Map(keys.map((key) => [key, amounts.get(key)!]))); };
  const amountOf = (keys: string[]) => keys.reduce((sum, key) => sum + (amounts.get(key) ?? 0), 0);
  const selectionChanged = recording && [...recording].some(([key, amount]) => amounts.get(key) !== amount);
  const now = calendarClock();
  const reason = (booking: View) => {
    const open = booking.members.filter(waitingForPayment);
    const counts = new Map<string, number>();
    for (const member of open) {
      const text = member.status === "Performance confirmation needed"
        ? performanceStarted(booking, now) ? "Record who played" : "After the show" : member.status;
      counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    return [...counts.entries()].map(([text, n]) => n > 1 ? `${text} (${n})` : text).join(" · ") || booking.workflow.label;
  };

  const paid = paidIn(payments, day.slice(0, 7));
  const noDetails = Object.values(missing).flat();
  const due = (booking: View) => isDay(booking.dueOn) ? shortDay.format(noon(booking.dueOn)) : "date to be agreed";

  return (
    <section className="calm-page pay-page" aria-labelledby="calm-pay-title">
      <header className="calm-head"><div>
        <h2 id="calm-pay-title" className="calm-title">{all.length ? `${money(amountOf(all))} to pay to ${countWord(all.length).toLowerCase()} ${all.length === 1 ? "musician" : "musicians"}` : "Nothing to pay right now"}</h2>
        <p>{all.length ? "Pay from your bank as usual, then record it here." : `${money(paid)} paid in ${monthOnly.format(noon(day))}.`}</p>
      </div></header>
      <div className="today-rest pay-list">
        <div>
          {ready.map((booking) => {
            const members = booking.members.filter((member) => member.status === "Ready to pay");
            const late = isDay(booking.dueOn) && booking.dueOn < day;
            const keys = members.map((member) => booking.id + ":" + member.id);
            return <section key={booking.id} aria-labelledby={"pay-" + booking.id}>
              <header>
                <div><h2 id={"pay-" + booking.id}>{booking.act}{isDay(booking.date) && `, ${shortDay.format(noon(booking.date))}`}</h2>
                  <p data-late={late || undefined}>{late ? "Overdue, was due " : "Pay by "}{due(booking)}</p></div>
                {keys.length > 1 && <button type="button" className="desk-soft" disabled={busy} onClick={() => record(keys)}>Record all {keys.length}</button>}
              </header>
              <ul className="ledger-list">
                {members.map((member) => <li key={member.id}>
                  <strong>{member.name}</strong><b className="ledger-sum">{money(member.amount)}</b>
                  <button type="button" className="calm-primary" aria-label={`Record payment to ${member.name}`} disabled={busy} onClick={() => record([booking.id + ":" + member.id])}>Record payment</button>
                </li>)}
              </ul>
            </section>;
          })}
          {!ready.length && <p className="today-none">Fees show here when a show is played and the contract is signed.</p>}
        </div>
        <section aria-labelledby="calm-pay-waiting">
          <h2 id="calm-pay-waiting">Not ready yet</h2>
          {waiting.length ? <ul className="ledger-list">
            {waiting.map((booking) => <li key={booking.id}><a className="ledger-act" href={bookingDestination(booking.id)}>{booking.act}
              <small>{isDay(booking.date) ? shortDay.format(noon(booking.date)) : "No date"}. {reason(booking)}</small></a></li>)}
          </ul> : <p className="today-none">No fees are waiting on anything.</p>}
        </section>
      </div>

      {recording && dialog(<form className="pay-record" onSubmit={async (event) => {
        event.preventDefault();
        if (selectionChanged || busy) return;
        const data = new FormData(event.currentTarget);
        const saved = await onRecord([...recording.keys()].map((key) => { const [bookingId, memberId] = key.split(":"); return { bookingId, memberId }; }), {
          paidOn: String(data.get("paidOn") ?? ""), reference: String(data.get("reference") ?? ""), by: String(data.get("by") ?? ""),
        });
        if (saved) { rememberDeviceName(String(data.get("by") ?? "")); setRecording(null); }
      }}>
        <h2>Record {kr([...recording.values()].reduce((sum, amount) => sum + amount, 0))} kr. as paid</h2>
        {selectionChanged ? <p className="error" role="alert">The selected fees changed. Close this window and review the payment list again.</p> : <>
        <p>{recording.size} {recording.size === 1 ? "fee" : "fees"}. Check the bank details, pay from your bank, then save.</p>
        {ready.filter((booking) => booking.members.some((member) => recording.has(booking.id + ":" + member.id)))
          .map((booking) => <div key={booking.id}>{instructions(booking, booking.members.filter((member) => recording.has(booking.id + ":" + member.id)),
            (names) => setMissing((value) => ({ ...value, [booking.id]: names })))}</div>)}
        <div className="pay-fields">
          <label>Date paid<input name="paidOn" type="date" required defaultValue={day} max={day} /></label>
          <label>Bank reference<input name="reference" maxLength={300} /></label>
          <label>Your name<input name="by" required minLength={2} maxLength={300} defaultValue={deviceName()} /></label>
        </div>
        {noDetails.length > 0 && <p className="error" role="alert">Bank details are missing for {noDetails.join(", ")}. Get them from the musician and pay first. Save only if the money has been sent.</p>}
        <button className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save payment"}</button>
        </>}
      </form>, () => setRecording(null))}
    </section>
  );
}
