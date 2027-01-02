"use client";

import { bookingSteps, readyToPay } from "@/lib/booking-steps";
import { bookingActionLabels, bookingDestination, contractGap } from "@/lib/workflow-copy";
import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { useEffect, useState, type ReactNode } from "react";
import { calendarClock, nightOrder, performanceStarted, showTimes } from "@/lib/calendar-view";
import { money, today } from "@/lib/basics";
import { readyActs, readyFees } from "@/lib/control-nav";
import { keptAccounts, lookUpAccounts } from "@/lib/pay-accounts";
import type { WorkspaceView } from "@/lib/workspace-view";
import { countWord, tonightHeadline } from "@/lib/headline";
import { chevron, calmStatus, StatusMark } from "./CalmBookings";
import { ActStage } from "./ActStage";
import { askAccounts, PayAct, type PayWarnings } from "./PayAct";
import { NightStrip, nightName, stripDays } from "./NightStrip";
import { Amount, kr } from "./CalmMotion";
import { bandPicture } from "@/lib/band-gradient";
import { monthCells } from "@/lib/month";
import { BandPicture } from "./BandPicture";
import { RowDate, RowPicture, RowStatus, RowWhat, ShowRow } from "./ShowRow";
import { StageGlass } from "./StageGlass";
import type { View } from "./BookingParts";
import { dayFormat, dayMonth, fullDay, isDay, longDay, monthOnly, monthShort, monthYear, noon, shortDay, weekdayShort } from "@/lib/day-format";

const waitingForPayment = (member: View["members"][number]) =>
  !["Paid", "Cancelled", "Ready to pay", "Artist absent", "Exception resolved"].includes(member.status);

const byNight = (a: View, b: View) => nightOrder(a).localeCompare(nightOrder(b));

type Snapshot = WorkspaceView & { checkedAt: number };

/** What was paid out in one month, given as yyyy-mm. */
const paidIn = (payments: Snapshot["workspace"]["payments"], month: string) =>
  payments.filter((payment) => !payment.voidReason && payment.paidOn.startsWith(month))
    .reduce((sum, payment) => sum + (payment.kind === "Refund" ? -payment.amount : payment.amount), 0);

const ofTotal = (count: number, total: number) => total ? `${count} of ${total}` : String(count);

/** Today: the job as the title, the next two weeks, the chosen night on its line of hours, then the rest. */
export function CalmToday({ snapshot, renderAction, onOpen, onPayments, onRunningOrder, onCalendar }: {
  snapshot: Snapshot;
  /** The button that does the next step for a booking, or null when the step needs the booking open. */
  renderAction: (booking: View) => ReactNode;
  onOpen: (id: string) => void;
  onPayments: () => void;
  onRunningOrder: () => void;
  onCalendar: () => void;
}) {
  const day = today();
  const [night, setNight] = useState(day);
  const bookings = snapshot.bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived);
  const status = calmStatus(bookings);
  const byDate = (a: View, b: View) => a.date.localeCompare(b.date) || nightOrder(a).localeCompare(nightOrder(b));
  const acts = bookings.filter((booking) => booking.date === night).sort(byNight);
  const ready = bookings.flatMap((booking) => booking.members.filter((member) => member.status === "Ready to pay"));
  const readyAmount = ready.reduce((sum, member) => sum + member.amount, 0);
  const toPay = bookings.map((booking) => ({ booking, amount: readyToPay(booking) }))
    .filter(({ amount }) => amount > 0).sort((a, b) => a.booking.dueOn.localeCompare(b.booking.dueOn));
  const paid = paidIn(snapshot.workspace.payments, day.slice(0, 7));
  // A fee to pay is on the payment card, so it is not listed twice.
  const needs = bookings.filter((booking) => booking.date !== night && booking.workflow.action !== "pay" && ["you", "problem"].includes(status.get(booking.id)!.kind)).sort(byDate);
  // The strip above already has the nearest nights.
  const last = stripDays(day).at(-1)!;
  const next = bookings.filter((booking) => isDay(booking.date) && booking.date > last && !needs.includes(booking)).sort(byDate).slice(0, 4);
  const allNeeds = bookings.filter((booking) => ["you", "problem"].includes(status.get(booking.id)!.kind)).length;
  const title = tonightHeadline(bookings.filter((booking) => booking.date === day), allNeeds);
  const contract = (booking: View) => {
    const { kind, text } = status.get(booking.id)!, { signed, needed } = bookingSteps(booking);
    const gap = booking.confirmedAt && contractGap(booking);
    if (gap) return { text: gap.text, you: gap.venue };
    if (kind === "you" || kind === "problem") return { text, you: true };
    return { text: booking.tentative ? "After you confirm" : booking.members.length ? `${ofTotal(signed, needed)} signed` : "After they join", you: false };
  };
  const row = (booking: View, action: ReactNode) => {
    const { kind, text } = status.get(booking.id)!;
    return <li key={booking.id} className="show-row">
      <RowDate date={booking.date} today={day} /><RowPicture booking={booking} />
      <button type="button" className="ledger-act" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>
        <RowWhat name={booking.act} date={booking.date} hours={showTimes(booking)} today={day} /></button>
      <RowStatus kind={kind}>{text}</RowStatus>
      {action}
    </li>;
  };

  return (
    <section className="calm-page calm-today" aria-labelledby="calm-today-title">
      <header className="calm-head">
        <div><h1 id="calm-today-title">{title}</h1></div>
        <div className="head-tools">
          <time className="programme-date" dateTime={day} aria-label={longDay.format(noon(day))}>
            <b>{Number(day.slice(8))}</b><span>{monthOnly.format(noon(day))}<small>{dayFormat({ weekday: "long" }).format(noon(day))}</small></span>
          </time>
          <button type="button" className="desk-soft" onClick={onRunningOrder}>Running order</button>
          <button type="button" className="desk-soft" onClick={onCalendar}>Calendar</button>
        </div>
      </header>
      <NightStrip shows={bookings} today={day} picked={night} onPick={setNight} />

      {/* A night without acts shows nothing here: the strip already says that it is free. */}
      {acts.length > 0 && <section className="night-line" aria-label={night === day ? "Tonight" : nightName(night)}>
        {night !== day && <h2>{nightName(night)}</h2>}
          <ol className="line-acts">
            {acts.map((booking) => {
              const { total, states } = bookingSteps(booking), agreed = contract(booking);
              return <li key={booking.id} className="desk-card">
                <ActStage booking={booking} />
                <div>
                  <dl>
                    <div><dt>Musicians</dt><dd>{booking.members.length ? ofTotal(booking.members.length, booking.expectedMembers) + " joined" : "Not joined yet"}</dd></div>
                    <div><dt>Contract</dt><dd data-you={agreed.you || undefined}>{agreed.text}</dd></div>
                    <div><dt>Fees</dt><dd>{total > 0 ? money(total) + (states[3] === "done" ? " paid" : "") : "No fee yet"}</dd></div>
                  </dl>
                  <div className="line-actions">{renderAction(booking)}
                    <button type="button" className="desk-soft" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>Open booking</button></div>
                </div>
              </li>;
            })}
          </ol>
      </section>}

      <div className="today-rest">
        {(needs.length > 0 || !toPay.length) && <section className="desk-card" aria-labelledby="calm-needs"><h2 id="calm-needs">Also needs you</h2>
          {needs.length ? <ul className="ledger-list">{needs.map((booking) => row(booking, renderAction(booking)))}</ul> : <p className="today-none">Nothing else needs you right now.</p>}
        </section>}
        <div className="today-pay" aria-label="Payment overview" role="group">
          <button type="button" className="pay-ready light-card" data-face="blue" onClick={onPayments}>
            <span>Ready to pay</span>
            <b><Amount value={readyAmount} /></b>
            {toPay.length ? <span className="pay-lines">
              {toPay.slice(0, 3).map(({ booking, amount }) => <span key={booking.id}>
                <span>{booking.act}{isDay(booking.dueOn) && `, by ${dayMonth.format(noon(booking.dueOn))}`}</span><span>{kr(amount)}</span>
              </span>)}
              {toPay.length > 3 && <small>and {toPay.length - 3} more</small>}
            </span> : <small>Nothing to pay right now</small>}
          </button>
          <button type="button" className="pay-done desk-card light-card" data-face="warm" onClick={onPayments}>
            <span>Paid in {monthOnly.format(noon(day))}</span>
            <b><Amount value={paid} /></b>
          </button>
        </div>
      </div>

      {next.length > 0 && <section className="today-ahead" aria-labelledby="calm-week">
        <header><h2 id="calm-week">Later shows</h2></header>
        <ul>{next.map((booking) => {
          const { kind, text } = status.get(booking.id)!, time = showTimes(booking)?.start;
          return <li key={booking.id}><button type="button" className="desk-card" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>
            <span className="ahead-when"><b>{Number(booking.date.slice(8))}</b><span>{weekdayShort.format(noon(booking.date))} {monthShort.format(noon(booking.date))}{time && <><br />{time}</>}</span></span>
            <span><strong>{booking.act}</strong><span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span></span>
          </button></li>;
        })}</ul>
      </section>}
    </section>
  );
}

/** The calendar in the new layout: a month of days, each show a coloured block. */
export function CalmMonth({ bookings, onOpen, onRunningOrder }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  /** Not on a phone, where the first page does that job. */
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
  // This month's list starts tonight. The shows that have been wait under it, the latest first.
  const over = (date: string) => offset === 0 && date < day;
  const ahead = agenda.filter(([date]) => !over(date)), earlier = agenda.filter(([date]) => over(date)).reverse().flatMap(([, items]) => items);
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
  const row = (booking: View) => <li key={booking.id}>
    <button type="button" className="board-row show-row" data-cancelled={booking.cancelled || undefined} onClick={() => onOpen(booking.id)}>
      <ShowRow booking={booking} status={status.get(booking.id)!} today={day} />
    </button>
  </li>;

  return (
    <section className="calm-page calm-month" aria-labelledby="calm-month-title">
      <header className="calm-head">
        <div>
          <h1 id="calm-month-title" key={monthKey} data-calm-month-motion={direction}>{monthYear.format(first)}</h1>
          <p className="sr-only" aria-live="polite">{monthYear.format(first)}</p>
        </div>
        <div className="head-tools">
          <div className="month-step">
            <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}>{chevron("left")}</button>
            <button type="button" onClick={() => moveMonth(0)} disabled={offset === 0}><span className="month-wide">This month</span><span className="month-narrow">Today</span></button>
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
        {ahead.length > 0 && <ul aria-label={"Shows in " + monthYear.format(first)}>{ahead.flatMap(([, items]) => items.map(row))}</ul>}
        {!agenda.length ? <p className="today-none">No shows this month.</p> : !ahead.length && <p className="today-none">No more shows this month.</p>}
        {earlier.length > 0 && <details className="month-earlier quiet-disclosure">
          <summary>Earlier in {monthOnly.format(first)} <span>{earlier.length}</span></summary>
          <ul>{earlier.map(row)}</ul>
        </details>}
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
            {featured && <div className="stage-actions">{!featured.cancelled && featured.workflow.action === "sign"
              ? <a className="calm-primary" href={bookingDestination(featured.id, "sign")}>{bookingActionLabels.sign}</a>
              : <button type="button" className="calm-primary" onClick={() => onOpen(featured.id)}>Open booking</button>}</div>}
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

/** The title of the Payments page: how many are ready to be paid. The amount is on the dark card. */
export function payHeading(bookings: readonly View[]) {
  const fees = readyFees(bookings).length;
  return fees ? `${countWord(fees)} ${fees === 1 ? "musician" : "musicians"} to pay` : "Nothing to pay right now";
}

/** Payments: who to pay, one button each, and what holds the rest up. The page's title is payHeading. */
export function CalmPayments({ bookings, payments, musicians, busy, onRecord, onViewContract, dialog }: {
  bookings: readonly View[];
  payments: Snapshot["workspace"]["payments"];
  musicians: Snapshot["workspace"]["musicians"];
  busy: boolean;
  onViewContract?: (id: string) => void;
  /** Records the picked fees as paid; resolves true when saved. */
  onRecord: (members: { bookingId: string; memberId: string }[], fields: { paidOn: string; reference: string; by: string }) => Promise<boolean>;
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
  // Fees without bank details or with a new account, per booking, so the warning can also stand right above the Save button.
  const [warnings, setWarnings] = useState<Record<string, PayWarnings>>({});
  const chosen = picked.filter((key) => amounts.has(key));
  // "Tick all" leaves out fees without bank details, so it waits until every act has looked that up. They can still be ticked one by one.
  // The first time, the page waits a moment for that too, so the warnings do not push it down after it has been drawn.
  const [waited] = useState(() => !readyActs(bookings).every((act) => keptAccounts(act)));
  const [shown, setShown] = useState(!waited);
  useEffect(() => {
    if (shown) return;
    const show = () => setShown(true), limit = setTimeout(show, 1000);
    void Promise.allSettled(readyActs(bookings).map((act) => lookUpAccounts(act, askAccounts))).then(show);
    return () => clearTimeout(limit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  const [failed, setFailed] = useState<string[]>([]), [attempt, setAttempt] = useState(0);
  const checked = new Set(ready.flatMap(({ id }) => (warnings[id]?.checked ?? []).map((member) => id + ":" + member)));
  const known = all.every((key) => checked.has(key)), stuck = !known && ready.some(({ id }) => failed.includes(id));
  const lacking = new Set(ready.flatMap(({ id }) => (warnings[id]?.missing ?? []).map((member) => id + ":" + member.id)).filter((key) => amounts.has(key)));
  const payable = all.filter((key) => !lacking.has(key)), allTicked = known && chosen.length > 0 && payable.every((key) => chosen.includes(key));
  const toggle = (key: string) => setPicked((value) => value.includes(key) ? value.filter((item) => item !== key) : [...value, key]);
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

  const status = calmStatus(waiting);
  /** The same status as on every other page. When only some of the fees are ready, this says what holds the rest up. */
  const held = (booking: View) => booking.workflow.action === "pay" ? { kind: "wait" as const, text: reason(booking) } : status.get(booking.id)!;

  const paid = paidIn(payments, day.slice(0, 7));
  const warned = (kind: "missing" | "changed") => ready.flatMap((booking) => (warnings[booking.id]?.[kind] ?? []).filter((member) => recording?.has(booking.id + ":" + member.id)).map((member) => member.name));
  const noDetails = warned("missing"), newDetails = warned("changed");
  /** What a fee is for, how to reach the musician, and whether they have been paid here before. */
  const facts = (member: View["members"][number]) => {
    const musician = musicians.find(({ id }) => id === member.musicianId);
    const earlier = payments.filter((payment) => payment.musicianId === member.musicianId && payment.kind === "Payment" && !payment.voidReason).map(({ paidOn }) => paidOn).filter(isDay).sort();
    return {
      email: musician?.email || member.email, phone: musician?.phone,
      before: earlier.length ? `${earlier.length === 1 ? "Once" : `${earlier.length} times`}, last ${fullDay.format(noon(earlier.at(-1)!))}` : "No, this is the first time",
    };
  };
  const due = (booking: View) => isDay(booking.dueOn) ? dayMonth.format(noon(booking.dueOn)) : "date to be agreed";

  if (!shown) return <section className="calm-page pay-page" aria-label="To pay" aria-busy="true"><span className="sr-only" role="status">Loading payments…</span></section>;
  return (
    <section className="calm-page pay-page" aria-label="To pay" data-waited={waited || undefined}>
      <div className="pay-split">
      <div className="pay-side">
        <div className="pay-total light-card" data-face="blue">
          <h2>Ready to pay</h2>
          <p className="pay-sum"><Amount value={amountOf(all)} /></p>
          {all.length > 0 && <>
            <p role="status">{`${chosen.length} of ${all.length} ticked`}</p>
            {known && lacking.size > 0 && <p>{kr(amountOf([...lacking]))} kr. is waiting for bank details</p>}
            {stuck && <p role="alert">Could not check the bank details</p>}
            <div>
              {chosen.length > 0 && <button type="button" className="calm-primary" disabled={busy}
                onClick={() => { setRecording(new Map(chosen.map((key) => [key, amounts.get(key)!]))); }}>Record {kr(amountOf(chosen))} kr. as paid</button>}
              {stuck ? <button type="button" className="desk-soft" data-first={!chosen.length || undefined} onClick={() => { setFailed([]); setAttempt(attempt + 1); }}>Try again</button>
                : allTicked ? <button type="button" className="desk-soft" onClick={() => setPicked([])}>Clear</button>
                : payable.length > 0 && <button type="button" className="desk-soft" data-first={!chosen.length || undefined} disabled={!known}
                  onClick={() => setPicked([...new Set([...chosen, ...payable])])}>{known && lacking.size ? "Tick all with bank details" : "Tick all"}</button>}
            </div>
          </>}
        </div>
        <p className="pay-month light-card" data-face="warm"><span>Paid in {monthOnly.format(noon(day))}</span><b><Amount value={paid} /></b></p>
      </div>
      <div className="pay-list">
          {ready.map((booking) => {
            const late = isDay(booking.dueOn) && booking.dueOn < day;
            return <PayAct key={booking.id} booking={booking} members={booking.members.filter((member) => member.status === "Ready to pay")}
              chosen={(member) => chosen.includes(booking.id + ":" + member.id)} onToggle={(member) => toggle(booking.id + ":" + member.id)}
              facts={(member) => facts(member)} onViewContract={onViewContract}
              attempt={attempt} onChecked={(found) => {
                setWarnings(({ [booking.id]: _old, ...value }) => found ? { ...value, [booking.id]: found } : value);
                setFailed((value) => [...value.filter((id) => id !== booking.id), ...(found ? [] : [booking.id])]);
              }}
              played={"Played " + (isDay(booking.date) ? dayMonth.format(noon(booking.date)) : "on an unknown date")}
              due={due(booking)} late={late} />;
          })}
        <section className="desk-card pay-later" aria-labelledby="calm-pay-waiting">
          <h2 id="calm-pay-waiting">Not ready yet</h2>
          {waiting.length ? <ul className="ledger-list">
            {waiting.map((booking) => <li key={booking.id}><a className="board-row show-row" href={bookingDestination(booking.id)}>
              <ShowRow booking={booking} status={held(booking)} today={day} /></a></li>)}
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
        <p>{recording.size} {recording.size === 1 ? "fee" : "fees"}. Save when the money has been sent from your bank.</p>
        <div className="pay-fields">
          <label>Date paid<input name="paidOn" type="date" required defaultValue={day} max={day} /></label>
          <label>Bank reference<input name="reference" maxLength={300} /></label>
          <label>Your name<input name="by" required minLength={2} maxLength={300} defaultValue={deviceName()} /></label>
        </div>
        {noDetails.length > 0 && <p className="error" role="alert">Bank details are missing for {noDetails.join(", ")}. Save only if the money has been sent.</p>}
        {newDetails.length > 0 && <p className="error" role="alert">{newDetails.join(", ")} {newDetails.length === 1 ? "has a new bank account" : "have new bank accounts"} since the last payment. Save only if you have checked it with them.</p>}
        <button className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save payment"}</button>
        </>}
      </form>, () => setRecording(null))}
    </section>
  );
}
