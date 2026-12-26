"use client";

import { bookingSteps } from "@/lib/booking-steps";
import { bookingDestination, contractGap } from "@/lib/workflow-copy";
import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { useState, type ReactNode } from "react";
import { calendarClock, nightOrder, performanceStarted, showTimes } from "@/lib/calendar-view";
import { money, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { chevron, calmStatus, StatusMark } from "./CalmBookings";
import { Amount } from "./CalmMotion";
import { bandPicture } from "@/lib/band-gradient";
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
const needsShown = 3;

/** Today: tonight's act in front, the line-up, what needs the venue, money, and the days ahead. */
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
  const [picked, setPicked] = useState("");
  const [allNeeds, setAllNeeds] = useState(false);
  const day = today();
  const bookings = snapshot.bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived);
  const status = calmStatus(bookings);
  const byDate = (a: View, b: View) => a.date.localeCompare(b.date) || (showTimes(a)?.start ?? "").localeCompare(showTimes(b)?.start ?? "");
  const tonight = bookings.filter((booking) => booking.date === day).sort(byNight);
  const ready = bookings.filter((booking) => booking.members.some((member) => member.status === "Ready to pay"))
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
    .map((booking) => {
      const fees = booking.members.filter((member) => member.status === "Ready to pay");
      return { booking, fees: fees.length, amount: fees.reduce((sum, member) => sum + member.amount, 0) };
    });
  const readyAmount = ready.reduce((sum, item) => sum + item.amount, 0);
  const readyFees = ready.reduce((sum, item) => sum + item.fees, 0);
  const month = day.slice(0, 7);
  const paid = paidIn(snapshot.workspace.payments, month);
  const end = new Date(noon(day).getTime() + 14 * 86400000).toISOString().slice(0, 10);
  const upcoming = bookings.filter((booking) => isDay(booking.date) && booking.date > day).sort(byDate);
  const ahead = upcoming.filter((booking) => booking.date <= end);
  const needs = bookings.filter((booking) => ["you", "problem"].includes(status.get(booking.id)!.kind)).sort(byDate);
  // A pencilled act is listed but not counted, as on the phone's Tonight page.
  const booked = tonight.filter((booking) => !booking.tentative);
  const played = booked.filter((booking) => booking.confirmedAt).length;
  const featured = tonight.find((booking) => booking.id === picked) ?? tonight.find((booking) => !booking.confirmedAt) ?? tonight[0] ?? upcoming[0];
  const isTonight = featured?.date === day;
  // The picture and Tonight already ask for these. Leaving out the whole night, not only the act in the picture,
  // keeps this list still while someone looks through tonight's acts. A played act stays: Tonight only says "Played".
  const askedAbove = (booking: View) => booking.date === day ? !booking.confirmedAt : booking.id === featured?.id;
  const others = needs.filter((booking) => !askedAbove(booking));
  const also = others.length < needs.length;
  const start = featured && showTimes(featured)?.start;
  const mark = (booking: View) => {
    const { kind, text } = status.get(booking.id)!;
    // A tick would hide that the contract is still open.
    const gap = booking.confirmedAt && contractGap(booking);
    return gap ? { kind: gap.venue ? "you" as const : "wait" as const, text: gap.text }
      : booking.confirmedAt ? { kind: "done" as const, text: "Played" } : { kind, text };
  };

  return (
    <section className="calm-page calm-today" aria-labelledby="calm-today-title">
      <header className="calm-head">
        <h1 id="calm-today-title">Today</h1>
        <time className="programme-date" dateTime={day} aria-label={longDay.format(noon(day))}>
          <b>{Number(day.slice(8))}</b><span>{monthOnly.format(noon(day))}<small>{fmt({ weekday: "long" }).format(noon(day))}</small></span>
        </time>
      </header>

      <div className="today-bento">
        <article className="today-stage" aria-labelledby="today-stage-title">
          <BandPicture booking={featured} />
          {featured && <StageGlass picture={bandPicture(featured)} className="stage-when">
            {isTonight ? start ? `On stage ${start}` : "Tonight" : `Next up ${shortDay.format(noon(featured.date))}${start ? ", " + start : ""}`}</StageGlass>}
          <StageGlass picture={featured && bandPicture(featured)} className="stage-panel">
            <div aria-live="polite">
              <h2 id="today-stage-title">{featured ? featured.act : "No shows booked"}</h2>
              <p>{featured ? describe(featured) || mark(featured).text : "Add the first booking to fill the calendar."}</p>
            </div>
            <div className="stage-actions">
              {featured ? <>
                <button type="button" className="desk-soft" aria-haspopup="dialog" onClick={() => onOpen(featured.id)}>Open booking</button>
                {renderAction(featured)}
              </> : <button type="button" className="calm-primary" onClick={onNew}>New booking</button>}
            </div>
          </StageGlass>
        </article>

        <section className="today-lineup desk-card" aria-labelledby="calm-tonight">
          <header>
            <h2 id="calm-tonight">Tonight</h2>
            {booked.length > 0 && <span>{played} of {booked.length} played</span>}
          </header>
          {tonight.length ? <ul>
            {tonight.map((booking) => {
              const times = showTimes(booking);
              const { kind, text } = mark(booking);
              const chosen = booking.id === featured?.id;
              const { signed, needed, total, states } = bookingSteps(booking);
              return <li key={booking.id} data-chosen={chosen || undefined}>
                <button type="button" aria-pressed={chosen} onClick={() => setPicked(booking.id)}>
                  <span className="lineup-time"><b>{times?.start ?? "TBC"}</b>{times?.end && <small>to {times.end}</small>}</span>
                  <strong>{booking.act}</strong>
                  <span className="desk-pill" data-kind={kind}><StatusMark kind={kind} />{text}</span>
                </button>
                {chosen && <dl className="lineup-facts">
                  <div><dt>Musicians</dt><dd>{ofTotal(booking.members.length, booking.expectedMembers)} joined</dd></div>
                  <div><dt>Contracts</dt><dd>{ofTotal(signed, needed)} signed</dd></div>
                  <div><dt>Fees</dt><dd>{total > 0 ? money(total) + (states[3] === "done" ? " paid" : "") : "No fee yet"}</dd></div>
                </dl>}
              </li>;
            })}
          </ul> : <p className="today-none">No show tonight.</p>}
          {tonight.length > 0 && <button type="button" className="lineup-more" onClick={onRunningOrder}>Running order{chevron("right")}</button>}
        </section>

        <section className="today-needs desk-card" aria-labelledby="calm-needs">
          <header>
            <h2 id="calm-needs">{also ? "Also needs you" : "Needs you"} <span>{others.length}</span></h2>
            {others.length > needsShown && <button type="button" className="desk-soft" aria-expanded={allNeeds} onClick={() => setAllNeeds(!allNeeds)}>
              {allNeeds ? "Show fewer" : `Show all ${others.length}`}</button>}
          </header>
          {others.length ? <ul>
            {(allNeeds ? others : others.slice(0, needsShown)).map((booking) => {
              const { kind } = status.get(booking.id)!;
              return <li key={booking.id}>
                <div className="tile-picture">
                  <BandPicture booking={booking} />
                  <StageGlass picture={bandPicture(booking)} className="stage-when">
                    {booking.date === day ? "Tonight" : isDay(booking.date) ? shortDay.format(noon(booking.date)) : "No date"}</StageGlass>
                </div>
                <div className="needs-what">
                  <button type="button" className="needs-act" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>{booking.act}</button>
                  <small>{kind === "problem" && <StatusMark kind="problem" />}{describe(booking)}</small>
                </div>
                {renderAction(booking) ?? <button type="button" className="desk-soft" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>Open booking</button>}
              </li>;
            })}
          </ul> : <p className="today-none">{also ? "Nothing else needs you right now." : "Nothing needs you right now."}</p>}
        </section>

        <div className="today-pay" aria-label="Payment overview" role="group">
          <button type="button" className="pay-ready" onClick={onPayments}>
            <span>Ready to pay</span>
            <b><Amount value={readyAmount} /></b>
            {ready.length ? <span className="pay-lines">
              {ready.slice(0, 3).map(({ booking, amount }) => <span key={booking.id}>
                <span>{booking.act}{isDay(booking.dueOn) && `, by ${fmt({ day: "numeric", month: "short" }).format(noon(booking.dueOn))}`}</span><span>{kr(amount)}</span>
              </span>)}
              {ready.length > 3 && <small>{readyFees} fees from {ready.length} bookings</small>}
            </span> : <small>Nothing to pay right now</small>}
          </button>
          <button type="button" className="pay-done desk-card" onClick={onPayments}>
            <span>Paid in {monthOnly.format(noon(day))}</span>
            <b><Amount value={paid} /></b>
          </button>
        </div>
      </div>

      <section className="today-ahead" aria-labelledby="calm-week">
        <header>
          <h2 id="calm-week">Next two weeks <span>{ahead.length}</span></h2>
          <button type="button" className="desk-soft" onClick={onCalendar}>Calendar</button>
        </header>
        {ahead.length ? <ul>
          {ahead.map((booking) => {
            const { kind, text } = status.get(booking.id)!;
            const time = showTimes(booking)?.start;
            return <li key={booking.id}><button type="button" className="desk-card" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>
              <span className="ahead-when"><b>{Number(booking.date.slice(8))}</b><span>{fmt({ weekday: "short" }).format(noon(booking.date))} {fmt({ month: "short" }).format(noon(booking.date))}{time && <><br />{time}</>}</span></span>
              <span><strong>{booking.act}</strong><span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span></span>
            </button></li>;
          })}
        </ul> : <p className="today-none">Nothing booked in the next two weeks.</p>}
      </section>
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

/** Payments in the new layout: what can be paid now, picked by tapping, and what is still waiting. */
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
  const [picked, setPicked] = useState<string[]>([]);
  const [recording, setRecording] = useState<Map<string, number> | null>(null);
  // Musicians without bank details, per booking, so the warning can stand right above the Save button.
  const [missing, setMissing] = useState<Record<string, string[]>>({});
  const chosen = picked.filter((key) => amounts.has(key));
  const amountOf = (keys: string[]) => keys.reduce((sum, key) => sum + (amounts.get(key) ?? 0), 0);
  const selectionChanged = recording && [...recording].some(([key, amount]) => amounts.get(key) !== amount);
  const toggle = (key: string) => setPicked((value) => value.includes(key) ? value.filter((item) => item !== key) : [...value, key]);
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
      <div className="pay-split">
        <div className="pay-side">
        <article className="today-stage pay-panel">
          <p className="stage-when desk-glass">Ready to pay</p>
          <div className="stage-panel desk-glass">
          <div>
            <h2 id="calm-pay-title"><Amount value={amountOf(all)} /></h2>
            <p className="pay-note">{all.length === 0 ? "Nothing to pay right now." : `${all.length} ${all.length === 1 ? "fee" : "fees"}. Pay from your bank as usual, then record it here.`}</p>
          </div>
          {all.length > 0 && <div className="pay-actions">
            <button type="button" className="calm-primary" disabled={!chosen.length || busy}
              onClick={() => { setMissing({}); setRecording(new Map(chosen.map((key) => [key, amounts.get(key)!]))); }}>
              {chosen.length ? `Record ${kr(amountOf(chosen))} kr. as paid` : "Pick fees to record"}</button>
            <button type="button" className="desk-soft" onClick={() => setPicked(chosen.length === all.length ? [] : all)}>
              {chosen.length === all.length ? "Clear" : "Pick all"}</button>
          </div>}
          </div>
        </article>
        <p className="pay-month"><span>Paid in {monthOnly.format(noon(day))}</span><b><Amount value={paid} /></b></p>
        </div>

        <div className="pay-list">
          {ready.map((booking) => {
            const members = booking.members.filter((member) => member.status === "Ready to pay");
            const late = isDay(booking.dueOn) && booking.dueOn < day;
            return <section key={booking.id} className="desk-card" aria-labelledby={"pay-" + booking.id}>
              <header>
                <div><h2 id={"pay-" + booking.id}>{booking.act}</h2><p>Played {isDay(booking.date) ? shortDay.format(noon(booking.date)) : "on an unknown date"}</p></div>
                <span className="desk-pill" data-kind={late ? "problem" : undefined}>{late && <StatusMark kind="problem" />}{late ? "Overdue, was due " : "Pay by "}{due(booking)}</span>
              </header>
              <ul>
                {members.map((member) => {
                  const key = booking.id + ":" + member.id;
                  return <li key={member.id}><label className="pay-pick" data-on={chosen.includes(key) || undefined}>
                    <input type="checkbox" checked={chosen.includes(key)} onChange={() => toggle(key)} />
                    <span>{member.name}</span><b>{kr(member.amount)} kr.</b>
                  </label></li>;
                })}
              </ul>
            </section>;
          })}

          <section className="desk-card" aria-labelledby="calm-pay-waiting">
            <header><h2 id="calm-pay-waiting">Not ready yet <span>{waiting.length}</span></h2></header>
            {waiting.length ? <ul>
              {waiting.map((booking) => <li key={booking.id}><a className="pay-waiting" href={bookingDestination(booking.id)}>
                <span className="row-date" data-today={booking.date === day || undefined}>
                  <b>{isDay(booking.date) ? Number(booking.date.slice(8)) : "?"}</b>
                  <small>{isDay(booking.date) ? fmt({ month: "short" }).format(noon(booking.date)) : "No date"}</small>
                </span>
                <span className="row-what"><strong>{booking.act}</strong><small>{reason(booking)}</small></span>
                {chevron("right")}
              </a></li>)}
            </ul> : <p className="today-none">No fees are waiting on anything.</p>}
          </section>
        </div>
      </div>

      {recording && dialog(<form className="pay-record" onSubmit={async (event) => {
        event.preventDefault();
        if (selectionChanged || busy) return;
        const data = new FormData(event.currentTarget);
        const saved = await onRecord([...recording.keys()].map((key) => { const [bookingId, memberId] = key.split(":"); return { bookingId, memberId }; }), {
          paidOn: String(data.get("paidOn") ?? ""), reference: String(data.get("reference") ?? ""), by: String(data.get("by") ?? ""),
        });
        if (saved) { rememberDeviceName(String(data.get("by") ?? "")); setRecording(null); setPicked([]); }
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
