"use client";

import { useState, type ReactNode } from "react";
import { showTimes } from "@/lib/calendar-view";
import { money, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { calmStatus, StatusMark } from "./CalmBookings";
import { CalmCount } from "./CalmMotion";
import type { View } from "./BookingParts";
import { PerformanceIdentity, ScoreArrow } from "./PerformanceScore";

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

function FolioSetList({ bookings, status, onOpen, performedStatus = false }: {
  bookings: readonly View[]; status: ReturnType<typeof calmStatus>; onOpen: (id: string) => void; performedStatus?: boolean;
}) {
  const groups = new Map<string, View[]>();
  for (const booking of bookings) {
    const start = showTimes(booking)?.start || "TBC";
    groups.set(start, [...(groups.get(start) ?? []), booking]);
  }
  return <ul className="folio-set-list">
    {[...groups.entries()].map(([start, shows]) => <li className="folio-set-group" key={start}>
      <div className="folio-set-stamp"><b>{start}</b><span>{shows.length === 1 ? "1 act" : shows.length + " acts"}</span></div>
      <ul className="folio-set-records">{shows.map(booking => {
        const times = showTimes(booking);
        const { kind, text } = status.get(booking.id)!;
        const played = performedStatus && Boolean(booking.confirmedAt);
        return <li key={booking.id}><button className="folio-set-record" type="button" onClick={() => onOpen(booking.id)}
          data-cancelled={booking.cancelled || undefined} aria-label={booking.act + ", " + start + ", " + (played ? "Played" : text)}>
          <PerformanceIdentity name={booking.act} meta={[times?.end ? "Until " + times.end : "", booking.members.length ? booking.members.length + (booking.members.length === 1 ? " musician" : " musicians") : "Lineup pending"].filter(Boolean).join(" · ")} />
          <span className="score-cue"><span className="calm-status" data-kind={played ? "done" : kind}><StatusMark kind={played ? "done" : kind} />{played ? "Played" : text}</span><ScoreArrow /></span>
        </button></li>;
      })}</ul>
    </li>)}
  </ul>;
}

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
  const minute = (time?: string) => {
    if (!time || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h,m] = time.split(":").map(Number);
    return h * 60 + m;
  };
  const formattedMinute = (n: number) => String(Math.floor(n / 60) % 24).padStart(2, "0") + ":" + String(n % 60).padStart(2,"0");
  const spans = tonight.flatMap((booking) => {
    const times = showTimes(booking);
    const start = minute(times?.start), finish = minute(times?.end);
    if (start === null || finish === null || start === finish) return [];
    return [{ booking, start, end: finish < start ? finish + 1440 : finish }];
  });
  const firstMinute = spans.length ? Math.min(...spans.map(s => s.start)) : 0;
  const lastMinute = spans.length ? Math.max(...spans.map(s => s.end)) : 0;
  const spanMinutes = lastMinute - firstMinute;

  return (
    <section className="calm-page calm-today" aria-labelledby="calm-today-title">
      <header className="score-mast" aria-label="Today's programme">
        <div className="score-date">
          <h1 id="calm-today-title">Today</h1>
          <time dateTime={day} aria-label={longDay.format(noon(day))}><b>{day.slice(8)}</b><span>{monthOnly.format(noon(day))}<small>{fmt({ weekday: "long" }).format(noon(day))} / {day.slice(0, 4)}</small></span></time>
        </div>
        <div className="score-day-total">
          <strong>{tonight.length}</strong><span>{tonight.length === 1 ? "performance" : "performances"}<small>{confirmed} confirmed</small></span>
        </div>
        <button type="button" className="score-run-link" onClick={onRunningOrder}>Running order <ScoreArrow /></button>
        {spanMinutes > 0 && <section className="folio-set-map" aria-label="Show times">
          <h2>Show times</h2>
          <div className="folio-set-scale"><time>{formattedMinute(firstMinute)}</time><time>{formattedMinute(lastMinute)}</time></div>
          <div className="folio-set-tracks">
            {spans.map(({booking,start,end}) => <button key={booking.id} className="folio-set-track" type="button"
              onClick={() => onOpen(booking.id)} aria-label={booking.act + ", " + formattedMinute(start) + " to " + formattedMinute(end)}
              title={booking.act + " · " + formattedMinute(start) + "–" + formattedMinute(end)}
              style={{"--set-start": ((start-firstMinute)/spanMinutes*100) + "%", "--set-length": ((end-start)/spanMinutes*100) + "%"} as React.CSSProperties}>
              <span data-confirmed={booking.confirmedAt ? "yes" : undefined} />
            </button>)}
          </div>
        </section>}
      </header>
      <div className="folio-today-main"><article className="score-bill" aria-labelledby="calm-tonight">
        <header className="score-bill-head"><h2 id="calm-tonight">Tonight</h2><span>Performance</span><span>Next action / status</span></header>
        {tonight.length ? <FolioSetList bookings={tonight} status={status} onOpen={onOpen} performedStatus /> : <div className="score-no-show"><strong>No show tonight.</strong>{next ? <p>Next up: <button type="button" className="calm-inline" onClick={() => onOpen(next.id)}>{next.act}</button>, {shortDay.format(noon(next.date))}.</p> : <button type="button" className="calm-primary" onClick={onNew}>New booking</button>}</div>}
      </article></div>
      <aside className="folio-today-side"><div className="score-queue">{todo}</div>

        <section className="score-money" aria-label="Payment overview">
          <h2>Fees</h2>
          <button type="button" className="calm-stat" onClick={onPayments}>
            <span>Ready to pay</span><b><CalmCount value={readyAmount} format={kr} /><i> kr.</i></b><small>{ready.length === 1 ? "1 fee" : `${ready.length} fees`}</small><ScoreArrow />
          </button>
          <button type="button" className="calm-stat" onClick={onPayments}>
            <span>Paid in {monthOnly.format(noon(day))}</span><b><CalmCount value={paid} format={kr} /><i> kr.</i></b><small>By payment date</small><ScoreArrow />
          </button>
        </section>
      </aside>
      <div className="score-underbill"><section className="score-upcoming" aria-labelledby="calm-week">
          <div className="focus-top"><h2 id="calm-week">Next two weeks <span>{ahead.length}</span></h2><button type="button" className="focus-all" onClick={onCalendar}>Calendar <ScoreArrow /></button></div>
          {ahead.length ? <ul className="calm-tiles">
            {ahead.map((booking) => {
              const { kind, text } = status.get(booking.id)!;
              return <li key={booking.id}><button type="button" className="focus-tile" data-kind={kind} onClick={() => onOpen(booking.id)}>
                <span className="focus-tile-when">{shortDay.format(noon(booking.date))}{showTimes(booking)?.start ? " · " + showTimes(booking)!.start : ""}</span>
                <b>{booking.act}</b><span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
              </button></li>;
            })}
          </ul> : <p className="calm-muted">Nothing booked in the next two weeks.</p>}
        </section>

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
      <aside className="folio-calendar-rail"><header className="calm-head calm-month-head">
        <div>
          <h1 id="calm-month-title" key={monthKey} data-calm-month-motion={direction}><span className="folio-calendar-label">Calendar</span><abbr className="folio-month-name" title={monthOnly.format(first)}>{fmt({ month: "short" }).format(first)}</abbr><span className="folio-year">{year}</span></h1>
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
      </aside><div className="calm-month-body">
        <div className="calm-grid" role="table" aria-labelledby="calm-month-title">
          <div className="calm-grid-row calm-grid-weekdays" role="row">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => <span key={name} role="columnheader">{name}</span>)}
          </div>
          {Array.from({ length: cells.length / 7 }, (_, row) => <div key={row} className="calm-grid-row" role="row">
            {cells.slice(row * 7, row * 7 + 7).map((cell) => <div key={cell.iso} role="cell" className="calm-cell"
              data-selected={cell.iso === selectedDay || undefined} data-out={!cell.inMonth || undefined} data-today={cell.iso === day || undefined} data-past={cell.iso < day || undefined}>
              <button type="button" className="calm-cell-n" disabled={!cell.inMonth} aria-pressed={cell.iso === selectedDay} aria-current={cell.iso === day ? "date" : undefined} onClick={() => setPickedDay(cell.iso)} aria-label={longDay.format(noon(cell.iso)) + ", " + (byDay.get(cell.iso)?.length ?? 0) + " performances"}>
                <time dateTime={cell.iso}>{cell.n}</time>
                {(byDay.get(cell.iso)?.length ?? 0) > 0 && <span className="score-day-count" aria-hidden="true">
                  {(byDay.get(cell.iso) ?? []).slice(0, 3).map((booking) => <StatusMark key={booking.id} kind={status.get(booking.id)!.kind} />)}
                  {(byDay.get(cell.iso)?.length ?? 0) > 3 && <small>+{byDay.get(cell.iso)!.length - 3}</small>}
                </span>}
              </button>
              {(byDay.get(cell.iso) ?? []).map(block)}
            </div>)}
          </div>)}
        </div>
        <section className="calendar-dispatch" aria-label="Selected date" aria-live="polite">
          <header><span>{fmt({ weekday: "long" }).format(noon(selectedDay))}</span><h2>{fmt({ day: "numeric", month: "short" }).format(noon(selectedDay))}</h2><p>{selectedShows.length} {selectedShows.length === 1 ? "show" : "shows"}</p></header>
          {selectedShows.length ? <FolioSetList bookings={selectedShows} status={status} onOpen={onOpen} /> : <p className="calm-muted">No shows on this date.</p>}
        </section>
        <section className="score-month-programme" aria-labelledby="score-month-programme-title">
          <h2 id="score-month-programme-title">Month programme <small>{monthCount} shows</small></h2>
          <ol className="calm-agenda" aria-label={"Shows in " + monthTitle.format(first)}>
            {agenda.length ? agenda.map(([date, items]) => <li key={date}>
              <p data-today={date === day || undefined}><time dateTime={date}><b>{date.slice(8)}</b><small>{fmt({ weekday: "short" }).format(noon(date))}{date === day ? " · Today" : ""}</small></time></p>
              <div>{items.map(block)}</div>
            </li>) : <li className="calm-muted">No shows this month.</li>}
          </ol>
        </section>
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

  const waitingGroups = new Map<string, View[]>();
  for (const booking of waiting) {
    const key = reason(booking);
    waitingGroups.set(key, [...(waitingGroups.get(key) ?? []), booking]);
  }

  return (
    <section className="calm-page calm-payments" aria-labelledby="calm-pay-title">
      <div className="folio-pay-due"><article className="calm-hero-card calm-pay-hero" data-empty={all.length === 0 || undefined}>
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

      </div>
      {waiting.length > 0 && <section className="calm-section" aria-labelledby="calm-pay-waiting">
        <h2 id="calm-pay-waiting">Not ready yet</h2>
        <div className="folio-payment-holds">
          {[...waitingGroups.entries()].map(([label, items]) => <section key={label} className="folio-payment-hold">
            <h3><StatusMark kind="wait" />{label}<span>{items.length}</span></h3>
            <ul>{items.map(booking => <li key={booking.id}>
              <time dateTime={isDay(booking.date) ? booking.date : undefined}>{isDay(booking.date) ? shortDay.format(noon(booking.date)) : "No date"}</time>
              <strong>{booking.act}</strong>
            </li>)}</ul>
          </section>)}
        </div>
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
