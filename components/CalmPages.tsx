"use client";

import { useState, type ReactNode } from "react";
import { showTimes } from "@/lib/calendar-view";
import { money, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { calmStatus, StatusMark } from "./CalmBookings";
import { CalmCount } from "./CalmMotion";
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

const chevron = (side: "left" | "right") => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={side === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>;

type Snapshot = WorkspaceView & { checkedAt: number };

/** Today in the new layout: what needs doing, tonight, money, and the days ahead, on one screen. */
export function CalmToday({ snapshot, todo, onOpen, onPayments, onRunningOrder, onCalendar, onNew }: {
  snapshot: Snapshot;
  /** The things-to-do deck, which carries the booking actions. */
  todo: ReactNode;
  onOpen: (id: string) => void;
  onPayments: () => void;
  onRunningOrder: () => void;
  onCalendar: () => void;
  onNew: () => void;
}) {
  const day = today();
  const bookings = snapshot.bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived);
  const status = calmStatus(bookings);
  const tonight = bookings.filter((booking) => booking.date === day)
    .sort((a, b) => (showTimes(a)?.start ?? "").localeCompare(showTimes(b)?.start ?? ""));
  const ready = bookings.flatMap((booking) => booking.members.filter((member) => member.status === "Ready to pay"));
  const readyAmount = ready.reduce((sum, member) => sum + member.amount, 0);
  const month = day.slice(0, 7);
  const paid = snapshot.workspace.payments.filter((payment) => !payment.voidReason && payment.paidOn.startsWith(month))
    .reduce((sum, payment) => sum + (payment.kind === "Refund" ? -payment.amount : payment.amount), 0);
  const end = new Date(noon(day).getTime() + 14 * 86400000).toISOString().slice(0, 10);
  const ahead = bookings.filter((booking) => isDay(booking.date) && booking.date > day && booking.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const next = bookings.filter((booking) => isDay(booking.date) && booking.date > day).sort((a, b) => a.date.localeCompare(b.date))[0];
  const confirmed = tonight.filter((booking) => booking.confirmedAt).length;

  return (
    <section className="calm-page calm-today" aria-labelledby="calm-today-title">
      <header className="calm-head">
        <div>
          <h1 id="calm-today-title">Today</h1>
          <p>{fmt({ weekday: "long" }).format(noon(day))} · {day.slice(0, 4)}</p>
        </div>
        <time className="programme-date" dateTime={day} aria-label={longDay.format(noon(day))}>
          <b>{day.slice(8)}<i>.</i>{day.slice(5, 7)}</b>
        </time>
      </header>
      <div className="today-grid">
        <div className="today-main">{todo}
          <div className="today-money" aria-label="Payment overview">
            <button type="button" className="calm-stat" onClick={onPayments}>
              <span>Ready to pay</span><b><CalmCount value={readyAmount} format={kr} /><i> kr.</i></b><small>{ready.length === 1 ? "1 fee" : `${ready.length} fees`}</small>
            </button>
            <button type="button" className="calm-stat" onClick={onPayments}>
              <span>Paid in {monthOnly.format(noon(day))}</span><b><CalmCount value={paid} format={kr} /><i> kr.</i></b><small>By payment date</small>
            </button>
      </div>
        </div>
        <aside className="today-side" aria-label="Tonight">
          <article className="today-tonight" aria-labelledby="calm-tonight">
            <div className="today-card-head">
              <h2 id="calm-tonight">Tonight</h2>
              {tonight.length > 0 && <span className="today-pill">{confirmed} of {tonight.length} confirmed</span>}
            </div>
            {tonight.length ? <ul className="today-acts">
              {tonight.map((booking) => {
                const times = showTimes(booking);
                const { kind, text } = status.get(booking.id)!;
                return <li key={booking.id}>
                  <button type="button" onClick={() => onOpen(booking.id)}>
                    <b>{times?.start ?? "—"}</b>
                    <span><strong>{booking.act}</strong><small className="show-meta">{[times?.end && "Until " + times.end, booking.members.length ? booking.members.length + (booking.members.length === 1 ? " musician" : " musicians") : "Lineup pending"].filter(Boolean).join(" · ")}</small>
                      <span className="calm-status" data-kind={booking.confirmedAt ? "done" : kind}>
                        <StatusMark kind={booking.confirmedAt ? "done" : kind} />{booking.confirmedAt ? "Played" : text}</span></span>
                    <svg className="show-open" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19 19 5M8 5h11v11" /></svg>
                  </button>
                </li>;
              })}
            </ul> : <p className="today-quiet">No show tonight.{next && <> Next up: <button type="button" className="calm-inline" onClick={() => onOpen(next.id)}>{next.act}</button>, {shortDay.format(noon(next.date))}.</>}</p>}
            {tonight.length > 0 ? <button type="button" className="calm-primary today-run" onClick={onRunningOrder}>Running order <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 19 19 5M8 5h11v11" /></svg></button>
              : !next && <button type="button" className="calm-primary today-run" onClick={onNew}>New booking</button>}
          </article>
          <section className="calm-section" aria-labelledby="calm-week">
        <div className="focus-top">
          <h2 id="calm-week">Next two weeks <span>{ahead.length}</span></h2>
          <button type="button" className="focus-all" onClick={onCalendar}>Calendar</button>
        </div>
        {ahead.length ? <ul className="calm-tiles">
          {ahead.map((booking) => {
            const { kind, text } = status.get(booking.id)!;
            return <li key={booking.id}><button type="button" className="focus-tile" data-kind={kind} onClick={() => onOpen(booking.id)}>
              <span className="focus-tile-when">{shortDay.format(noon(booking.date))}{showTimes(booking)?.start ? " · " + showTimes(booking)!.start : ""}</span>
              <b>{booking.act}</b>
              <span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
            </button></li>;
          })}
        </ul> : <p className="calm-muted">Nothing booked in the next two weeks.</p>}
          </section>
        </aside>
      </div>
    </section>
  );
}

/** The calendar in the new layout: a month of days, each show a coloured block. */
export function CalmMonth({ bookings, onOpen, onRunningOrder }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  onRunningOrder: () => void;
}) {
  const day = today();
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [{ offset, direction }, setMonth] = useState<{ offset: number; direction?: "forward" | "back" }>({ offset: 0 });
  function moveMonth(delta: -1 | 0 | 1) {
    setPickedDay(null);
    setMonth((month) => {
      const offset = delta === 0 ? 0 : month.offset + delta;
      return { offset, direction: offset > month.offset ? "forward" : "back" };
    });
  }
  const base = noon(day.slice(0, 7) + "-01");
  base.setUTCMonth(base.getUTCMonth() + offset);
  const year = base.getUTCFullYear();
  const monthIndex = base.getUTCMonth();
  const first = new Date(Date.UTC(year, monthIndex, 1, 12));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, index) => {
    const date = new Date(Date.UTC(year, monthIndex, index - lead + 1, 12));
    return { iso: date.toISOString().slice(0, 10), inMonth: date.getUTCMonth() === monthIndex, n: date.getUTCDate() };
  });
  const visible = bookings.filter((booking) => !booking.retentionArchived);
  const status = calmStatus(visible);
  const byDay = new Map<string, View[]>();
  for (const booking of visible) {
    if (!isDay(booking.date)) continue;
    byDay.set(booking.date, [...(byDay.get(booking.date) ?? []), booking]);
  }
  for (const items of byDay.values()) items.sort((a, b) => (showTimes(a)?.start ?? "").localeCompare(showTimes(b)?.start ?? ""));
  const monthKey = first.toISOString().slice(0, 7);
  const agenda = [...byDay.entries()].filter(([date]) => date.startsWith(monthKey)).sort(([a], [b]) => a.localeCompare(b));
  const selectedDay = pickedDay?.startsWith(monthKey) ? pickedDay : day.startsWith(monthKey) ? day : agenda[0]?.[0] ?? monthKey + "-01";
  const selectedShows = byDay.get(selectedDay) ?? [];
  const pending = visible.filter((booking) => !isDay(booking.date) && !booking.cancelled);
  const monthCount = agenda.reduce((sum, [, items]) => sum + items.filter((booking) => !booking.cancelled).length, 0);
  const block = (booking: View) => {
    const { kind, text } = status.get(booking.id)!;
    const start = showTimes(booking)?.start;
    return <button key={booking.id} type="button" className="calm-block" data-kind={kind} data-cancelled={booking.cancelled || undefined}
      title={booking.act + " · " + text}
      onClick={() => onOpen(booking.id)}>
      <b>{booking.act}</b>
      <small className="calm-block-status">
        {!booking.cancelled && <StatusMark kind={kind} />}
        <span className="calm-block-caption">{start && <span className="calm-block-time">{start}</span>}<span className="calm-block-label">{start && " · "}{text}</span></span>
      </small>
    </button>;
  };

  return (
    <section className="calm-page calm-month" aria-labelledby="calm-month-title">
      <header className="calm-head calm-month-head">
        <div>
          <h1 id="calm-month-title" key={monthKey} data-calm-month-motion={direction}>{monthTitle.format(first)}</h1>
          <p aria-live="polite"><span className="sr-only">{monthTitle.format(first)}. </span>
            {monthCount === 0 ? "No shows this month" : monthCount === 1 ? "1 show this month" : `${monthCount} shows this month`}</p>
        </div>
        <div className="calm-head-actions calm-month-nav">
          <button type="button" className="calm-round" aria-label="Previous month" onClick={() => moveMonth(-1)}>{chevron("left")}</button>
          <button type="button" className="focus-all" onClick={() => moveMonth(0)} disabled={offset === 0}>Today</button>
          <button type="button" className="calm-round" aria-label="Next month" onClick={() => moveMonth(1)}>{chevron("right")}</button>
          <button type="button" className="focus-all" onClick={onRunningOrder}>Running order</button>
        </div>
      </header>
      <div className="calm-legend" role="group" aria-label="Booking statuses">
        {(["you", "problem", "wait", "pencil", "done"] as const).map((kind) => <span key={kind}><StatusMark kind={kind} />
          {{ you: "Needs you", problem: "Problem", wait: "Waiting on band", pencil: "Not confirmed", done: "Done" }[kind]}</span>)}
      </div>
      <div className="calm-month-body">
        <div className="calm-grid" role="table" aria-labelledby="calm-month-title">
          <div className="calm-grid-row calm-grid-weekdays" role="row">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name} role="columnheader">{name}</span>)}
          </div>
          {Array.from({ length: cells.length / 7 }, (_, row) => <div key={row} className="calm-grid-row" role="row">
            {cells.slice(row * 7, row * 7 + 7).map((cell) => <div key={cell.iso} role="cell" className="calm-cell"
              data-selected={cell.iso === selectedDay || undefined} data-out={!cell.inMonth || undefined} data-today={cell.iso === day || undefined} data-past={cell.iso < day || undefined}>
              <button type="button" className="calm-cell-n" disabled={!cell.inMonth} aria-pressed={cell.iso === selectedDay} aria-current={cell.iso === day ? "date" : undefined} onClick={() => setPickedDay(cell.iso)} aria-label={longDay.format(noon(cell.iso))}>
                <time dateTime={cell.iso}>{cell.n}</time>
              </button>
              {(byDay.get(cell.iso) ?? []).map(block)}
            </div>)}
          </div>)}
        </div>
        <section className="calendar-dispatch" aria-label="Selected date" aria-live="polite">
          <header><span>{fmt({ weekday: "long" }).format(noon(selectedDay))}</span><h2>{fmt({ day: "numeric", month: "short" }).format(noon(selectedDay))}</h2><p>{selectedShows.length} {selectedShows.length === 1 ? "show" : "shows"}</p></header>
          {selectedShows.length ? <ul>{selectedShows.map((booking) => {
            const { kind, text } = status.get(booking.id)!;
            const times = showTimes(booking);
            return <li key={booking.id}><button type="button" onClick={() => onOpen(booking.id)}>
              <span className="dispatch-time">{times?.start ?? "—"}{times?.end ? " – " + times.end : ""}</span>
              <strong>{booking.act}</strong>
              <span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
            </button></li>;
          })}</ul> : <p className="calm-muted">No shows on this date.</p>}
        </section>
        <ol className="calm-agenda" aria-label={"Shows in " + monthTitle.format(first)}>
          {agenda.length ? agenda.map(([date, items]) => <li key={date}>
            <p data-today={date === day || undefined}>{date === day ? "Today" : shortDay.format(noon(date))}</p>
            <div>{items.map(block)}</div>
          </li>) : <li className="calm-muted">No shows this month.</li>}
        </ol>
      </div>
      {pending.length > 0 && <section className="calm-section" aria-labelledby="calm-pending">
        <h2 id="calm-pending">Date to be agreed</h2>
        <div className="calm-pending">{pending.map(block)}</div>
      </section>}
    </section>
  );
}

/** Payments in the new layout: what can be paid now, picked by tapping, and what is still waiting. */
export function CalmPayments({ bookings, busy, onRecord, instructions, dialog }: {
  bookings: readonly View[];
  busy: boolean;
  /** Records the picked fees as paid; resolves true when saved. */
  onRecord: (members: { bookingId: string; memberId: string }[], fields: { paidOn: string; reference: string; by: string }) => Promise<boolean>;
  /** Bank details for one booking's picked musicians. */
  instructions: (booking: View, members: View["members"]) => React.ReactNode;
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
  const [picked, setPicked] = useState<string[]>([]);
  const [recording, setRecording] = useState<Map<string, number> | null>(null);
  const chosen = picked.filter((key) => amounts.has(key));
  const amountOf = (keys: string[]) => keys.reduce((sum, key) => sum + (amounts.get(key) ?? 0), 0);
  const selectionChanged = recording && [...recording].some(([key, amount]) => amounts.get(key) !== amount);
  const toggle = (key: string) => setPicked((value) => value.includes(key) ? value.filter((item) => item !== key) : [...value, key]);
  const reason = (booking: View) => {
    const open = booking.members.filter(waitingForPayment);
    const counts = new Map<string, number>();
    for (const member of open) counts.set(member.status, (counts.get(member.status) ?? 0) + 1);
    return [...counts.entries()].map(([text, n]) => n > 1 ? `${text} (${n})` : text).join(" · ") || booking.workflow.label;
  };

  return (
    <section className="calm-page calm-payments" aria-labelledby="calm-pay-title">
      <article className="calm-hero-card calm-pay-hero" data-empty={all.length === 0 || undefined}>
        <div>
          <p className="calm-hero-label">Ready to pay</p>
          <h2 id="calm-pay-title"><CalmCount value={amountOf(all)} format={kr} /><i> kr.</i></h2>
          <p className="calm-hero-text">{all.length === 0 ? "Nothing to pay right now." : `${all.length} ${all.length === 1 ? "fee" : "fees"}. Pay from your bank as usual, then record it here.`}</p>
        </div>
        {all.length > 0 && <div className="calm-pay-actions">
          <button type="button" className="focus-all" onClick={() => setPicked(chosen.length === all.length ? [] : all)}>
            {chosen.length === all.length ? "Clear" : "Pick all"}</button>
          <button type="button" className="calm-primary" disabled={!chosen.length || busy}
            onClick={() => setRecording(new Map(chosen.map((key) => [key, amounts.get(key)!])))}>
            {chosen.length ? `Record ${kr(amountOf(chosen))} kr. as paid` : "Pick fees to record"}</button>
        </div>}
      </article>

      {ready.length > 0 && <div className="calm-pay-grid">
        {ready.map((booking) => {
          const members = booking.members.filter((member) => member.status === "Ready to pay");
          return <article key={booking.id} className="calm-pay-card">
            <header><b>{booking.act}</b><span>{isDay(booking.date) ? shortDay.format(noon(booking.date)) : "No date"} · pay by {isDay(booking.dueOn) ? shortDay.format(noon(booking.dueOn)) : "—"}
              {isDay(booking.dueOn) && booking.dueOn < day && <em> · overdue</em>}</span></header>
            <ul>
              {members.map((member) => {
                const key = booking.id + ":" + member.id;
                return <li key={member.id}><label className="calm-pick" data-on={chosen.includes(key) || undefined}>
                  <input type="checkbox" checked={chosen.includes(key)} onChange={() => toggle(key)} />
                  <span>{member.name}</span><b>{kr(member.amount)} kr.</b>
                </label></li>;
              })}
            </ul>
          </article>;
        })}
      </div>}

      {waiting.length > 0 && <section className="calm-section" aria-labelledby="calm-pay-waiting">
        <h2 id="calm-pay-waiting">Not ready yet</h2>
        <ul className="calm-tiles">
          {waiting.map((booking) => <li key={booking.id}><div className="focus-tile" data-kind="wait">
            <span className="focus-tile-when">{isDay(booking.date) ? shortDay.format(noon(booking.date)) : "No date"}</span>
            <b>{booking.act}</b>
            <span className="calm-status" data-kind="wait"><StatusMark kind="wait" />{reason(booking)}</span>
          </div></li>)}
        </ul>
      </section>}

      {recording && dialog(<form className="calm-record" onSubmit={async (event) => {
        event.preventDefault();
        if (selectionChanged || busy) return;
        const data = new FormData(event.currentTarget);
        const saved = await onRecord([...recording.keys()].map((key) => { const [bookingId, memberId] = key.split(":"); return { bookingId, memberId }; }), {
          paidOn: String(data.get("paidOn") ?? ""), reference: String(data.get("reference") ?? ""), by: String(data.get("by") ?? ""),
        });
        if (saved) { setRecording(null); setPicked([]); }
      }}>
        <h2>Record {kr([...recording.values()].reduce((sum, amount) => sum + amount, 0))} kr. as paid</h2>
        {selectionChanged ? <p className="error" role="alert">The selected fees changed. Close this window and review the payment list again.</p> : <>
        <p className="calm-muted">{recording.size} {recording.size === 1 ? "fee" : "fees"}. Check the bank details, pay from your bank, then save.</p>
        {ready.filter((booking) => booking.members.some((member) => recording.has(booking.id + ":" + member.id)))
          .map((booking) => <div key={booking.id}>{instructions(booking, booking.members.filter((member) => recording.has(booking.id + ":" + member.id)))}</div>)}
        <div className="calm-record-fields">
          <label>Date paid<input name="paidOn" type="date" required defaultValue={day} max={day} /></label>
          <label>Bank reference<input name="reference" maxLength={300} /></label>
          <label>Your name<input name="by" required minLength={2} maxLength={300} /></label>
        </div>
        <button className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save payment"}</button>
        </>}
      </form>, () => setRecording(null))}
    </section>
  );
}
