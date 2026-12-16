"use client";
import { showTimes } from "@/lib/calendar-view";
import { useState } from "react";
import { EmailDelivery } from "./EmailDelivery";
import { controlCenter } from "@/lib/control-center";
import { queueAreas, queueArea as area, queueDueOn as dueOn, queueUrgency as urgency, type QueueItem } from "@/lib/control-nav";
import { isIsoDate } from "@/lib/civil-date";
import { money, net, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { bookingDestination } from "@/lib/workflow-copy";
import type { WorkspacePage } from "@/lib/workspace-location";
import { useWorkspaceHref } from "./WorkspaceSurface";

const filters = ["All", ...queueAreas] as const;
const dateFormat = new Intl.DateTimeFormat("en-DK", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-DK", { dateStyle: "full", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-DK", { month: "long", year: "numeric", timeZone: "UTC" });
const dateValue = (day: string) => new Date(day + "T12:00:00Z");
const shortDate = (day: string) => isIsoDate(day) ? dateFormat.format(dateValue(day)) : "Date pending";

export default function DesktopOverview({ snapshot, navigate, accept }: {
  snapshot: WorkspaceView;
  navigate: (page: WorkspacePage) => void;
  accept: (snapshot: WorkspaceView) => void;
}) {
  const href = useWorkspaceHref();
  const day = today();
  const [period, setPeriod] = useState(day.slice(0, 7));
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [selectedId, setSelectedId] = useState("");
  const { bookings, workspace } = snapshot;
  const { nextActions, waiting, today: showsToday } = controlCenter(bookings, day);
  const queue = [...nextActions].sort((a, b) => {
    return urgency(a, day) - urgency(b, day) || Number(b.group === "blockers") - Number(a.group === "blockers") ||
      dueOn(a).localeCompare(dueOn(b)) || a.booking.act.localeCompare(b.booking.act);
  });
  const todayIds = new Set(showsToday.map(booking => booking.id));
  const listed = queue.filter(item => !todayIds.has(item.booking.id));
  const visible = filter === "All" ? listed : listed.filter(item => area(item) === filter);
  const active = bookings.filter(b => !b.cancelled && !b.retentionArchived);
  const ready = active.flatMap(booking => booking.members.filter(member => member.status === "Ready to pay"));
  const readyAmount = ready.reduce((sum, member) => sum + member.amount, 0);
  const paid = workspace.payments.filter(payment => payment.paidOn.startsWith(period))
    .reduce((sum, payment) => sum + net(payment), 0);
  const months = [...new Set([day.slice(0, 7), ...workspace.payments.map(p => p.paidOn.slice(0, 7)).filter(m => isIsoDate(m + "-01"))])].sort().reverse();
  const upcoming = active.filter(b => isIsoDate(b.date) && b.date > day).sort((a, b) =>
    a.date.localeCompare(b.date) || (showTimes(a)?.start || "99:99").localeCompare(showTimes(b)?.start || "99:99")).slice(0, 4);
  const selection = active.find(b => b.id === selectedId);
  const currentAction = queue.find(item => item.booking.id === selectedId);
  const previousMonth = (() => {
    const [year, month] = period.split("-").map(Number);
    return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
  })();
  const paidBefore = workspace.payments.filter(payment => payment.paidOn.startsWith(previousMonth))
    .reduce((sum, payment) => sum + net(payment), 0);
  const trend = paidBefore > 0 ? Math.round(((paid - paidBefore) / paidBefore) * 100) : null;
  const dated = queue.filter(item => isIsoDate(dueOn(item)) && dueOn(item) < day).map(item => dueOn(item)).sort()[0];
  const oldestDays = dated ? Math.round((dateValue(day).getTime() - dateValue(dated).getTime()) / 86_400_000) : 0;
  const tonight = [...showsToday].sort((a, b) => (showTimes(a)?.start || "99:99").localeCompare(showTimes(b)?.start || "99:99"));
  const nextShow = upcoming[0];
  const monthDay = Number(day.slice(8, 10));
  const reportingSeason = monthDay >= 25 || monthDay <= 5 || ["01", "07"].includes(day.slice(5, 7));
  const skat = workspace.reporting ?? [];
  const skatOpen = skat.reduce((sum, month) => sum + month.open, 0);
  const missingCpr = skat.reduce((sum, month) => sum + month.missingCpr, 0);
  const nextDue = skat[0];
  const daysLeft = nextDue ? Math.round((dateValue(nextDue.deadline).getTime() - dateValue(day).getTime()) / 86_400_000) : 0;
  const pipeline = filters.slice(1).map(label => ({ label, count: listed.filter(item => area(item) === label).length }));

  const toneOf = (item: (typeof queue)[number]) => { const rank = urgency(item, day); return rank === 0 ? "late" : rank === 1 ? "today" : "normal"; };
  const todayRows = tonight.map(booking => {
    const item = queue.find(entry => entry.booking.id === booking.id);
    return { booking, item, tone: item ? toneOf(item) : "ok" };
  });
  const otherRows = visible.map(item => ({ booking: item.booking, item, tone: toneOf(item) }));
  const inboxGroups = [
    { label: "Today", rows: todayRows },
    { label: "Overdue", rows: otherRows.filter(row => row.tone === "late") },
    { label: "Due today", rows: otherRows.filter(row => row.tone === "today") },
    { label: "Upcoming", rows: otherRows.filter(row => row.tone === "normal") },
  ].filter(group => group.rows.length);

  return <section className="desk-overview" aria-label="Venue overview">
    <header className="desk-overview-heading">
      <p className="desk-overview-date">{fullDate.format(dateValue(day))} · {workspace.venue?.name || "Your venue"}</p>
      <label className="desk-period">Payment month<select value={period} onChange={(e) => setPeriod(e.target.value)}>
        {months.map(m => <option key={m} value={m}>{monthFormat.format(dateValue(m + "-01"))}</option>)}
      </select></label>
    </header>
    <div className="inbox-grid">
      <div className="inbox-main">
        {tonight.length > 0 && <TonightCard id="desk-tonight-main" placement="main" acts={tonight} open={() => navigate("Calendar")} />}
        <section className="desk-portal-card inbox" aria-labelledby="desk-attention">
          <header>
            <div><h2 id="desk-attention">To do</h2>
              <p>{queue.length ? `${queue.length} ${queue.length === 1 ? "booking needs" : "bookings need"} the venue${tonight.length ? ` · ${tonight.length} ${tonight.length === 1 ? "act" : "acts"} tonight` : ""}` : tonight.length ? `${tonight.length} ${tonight.length === 1 ? "act" : "acts"} tonight, nothing blocking` : nextShow ? `All clear. Next show ${shortDate(nextShow.date)} · ${nextShow.act}` : "All clear"}</p></div>
            <button type="button" className="action-quiet" onClick={() => navigate("Bookings")}>All bookings →</button>
          </header>
          <div className="desk-queue-filters" aria-label="Action filters">
            {filters.map(label => <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}
          </div>
          {inboxGroups.length ? inboxGroups.map(group => <section className="inbox-group" key={group.label} aria-label={group.label}>
            <h3>{group.label}<span>{group.rows.length}</span></h3>
            <ul className="inbox-list">{group.rows.map(({ booking, item, tone }) => <li key={booking.id} className="inbox-row" data-tone={tone}
              data-selected={selectedId === booking.id || undefined}>
              <time dateTime={booking.date}>{group.label === "Today" ? (showTimes(booking)?.start || "–") : shortDate(booking.date)}</time>
              <button className="desk-record-select" type="button" aria-pressed={selectedId === booking.id} onClick={() => setSelectedId(booking.id)}>
                <strong>{booking.act}</strong>
                <small className="inbox-detail">{item ? (item.detail || item.title) : "Nothing blocking"}</small>
                <small className="inbox-step">{item ? item.title : booking.workflow.label}</small>
              </button>
              <span className="desk-status" data-tone={tone === "normal" ? undefined : tone}>{item ? item.title : booking.workflow.label}</span>
              <a className="row-action-link" data-kind={tone === "late" ? "alert" : undefined}
                href={href(item ? item.href : bookingDestination(booking.id))}>{item ? (item.cta || "Review booking") : "Open"}</a>
            </li>)}</ul>
          </section>) : <p className="desk-empty">Nothing needs the venue in this view.</p>}
        </section>
      </div>
      <div className="inbox-rail">
        {tonight.length > 0 && <TonightCard id="desk-tonight-rail" placement="rail" acts={tonight} open={() => navigate("Calendar")} />}
        <div className="desk-metrics">
          <article><span>Needs a venue action</span><strong>{queue.length}</strong><small>{oldestDays > 0 ? `Oldest overdue ${oldestDays} ${oldestDays === 1 ? "day" : "days"}` : `${waiting} waiting on a reply or show date`}</small></article>
          <button type="button" onClick={() => navigate("Calendar")}><span>Shows today</span><strong>{showsToday.length}</strong><small>Open Calendar →</small></button>
          <button type="button" onClick={() => navigate("Payments")}><span>Ready to pay</span><strong>{money(readyAmount)}</strong><small>{ready.length} {ready.length === 1 ? "fee" : "fees"} ready →</small></button>
          <button type="button" onClick={() => navigate("Reports")}><span>Net paid · {monthFormat.format(dateValue(period + "-01"))}</span><strong>{money(paid)}</strong><small>{trend === null ? "By actual payment date" : `${trend >= 0 ? "▲" : "▼"} ${Math.abs(trend)}% vs ${monthFormat.format(dateValue(previousMonth + "-01"))}`} →</small></button>
        </div>
        {snapshot.mailQueue && <EmailDelivery status={snapshot.mailQueue} accept={accept} />}
        {selection ? <section className="desk-portal-card desk-inspector" aria-label="Booking inspector">
          <header><div><small>Booking details</small><h2>{selection.act}</h2></div><button type="button" className="action-quiet" aria-label="Close booking inspector" onClick={() => setSelectedId("")}>×</button></header>
          <dl><div><dt>Performance</dt><dd>{shortDate(selection.date)} · {showTimes(selection)?.start || "Time pending"}</dd></div><div><dt>Lineup</dt><dd>{selection.members.length} of {selection.expectedMembers}</dd></div><div><dt>Fee per musician</dt><dd>{money(selection.fee)}</dd></div><div><dt>Status</dt><dd>{selection.workflow.label}</dd></div></dl>
          {currentAction && <p className="desk-inspector-detail">{currentAction.detail}</p>}
          <div className="desk-inspector-actions">
            {currentAction && <a className="button action-primary" href={href(currentAction.href)}>{currentAction.cta || "Review booking"}</a>}
            <a className="action-quiet" href={href(bookingDestination(selection.id))}>Full booking →</a>
          </div>
        </section> : <section className="desk-portal-card" aria-labelledby="desk-schedule">
          <header><div><h2 id="desk-schedule">Coming up</h2><p>Copenhagen time</p></div><button type="button" className="action-quiet" onClick={() => navigate("Calendar")}>Calendar →</button></header>
          {upcoming.length ? <ul className="desk-schedule">{upcoming.map(booking => <li key={booking.id}><button type="button" onClick={() => setSelectedId(booking.id)}>
            <time dateTime={booking.date}>{shortDate(booking.date)}</time><span><strong>{booking.act}</strong><small>{showTimes(booking)?.start || "Time pending"} · {booking.workflow.label}</small></span><span aria-hidden="true">→</span>
          </button></li>)}</ul> : <p className="desk-empty">No upcoming shows.</p>}
        </section>}
        {(reportingSeason || skatOpen > 0) && <section className="desk-portal-card" aria-labelledby="desk-reporting">
          <header><div><h2 id="desk-reporting">Reporting to SKAT</h2>
            <p>{nextDue ? `${skatOpen} ${skatOpen === 1 ? "payment" : "payments"} to report · next deadline ${shortDate(nextDue.deadline)}` : "Nothing open"}</p></div></header>
          {nextDue && <ul className="desk-skat">{skat.map(month => <li key={month.month} data-tone={month.deadline < day ? "late" : month === nextDue && daysLeft <= 7 ? "soon" : undefined}>
            <span><strong>{monthFormat.format(dateValue(month.month + "-01"))}</strong>
              <small>{[month.bIncome && `${month.bIncome} B-income`, month.accountant && `${month.accountant} for the accountant`].filter(Boolean).join(" · ")}</small></span>
            <span className="desk-skat-due">{month.deadline < day ? "Overdue" : "Due"} {shortDate(month.deadline)}</span>
          </li>)}</ul>}
          {missingCpr > 0 && <p className="desk-skat-alert">{missingCpr} {missingCpr === 1 ? "payment is" : "payments are"} missing a CPR number. Add it under Musicians.</p>}
          <div className="desk-report-links">
            <button type="button" onClick={() => navigate("Tax reporting")}><strong>eIndkomst</strong><small>Review recorded honoraria and prepare an upload file</small></button>
            <button type="button" onClick={() => navigate("Reports")}><strong>Payment and grant reports</strong><small>Reconcile payments and review authority templates</small></button>
          </div>
        </section>}
      </div>
    </div>
  </section>;
}

type Booking = WorkspaceView["bookings"][number];

/** Tonight's running order, with one segment per act that fills when staff confirm who played. */
function TonightCard({ id, placement, acts, open }: { id: string; placement: "main" | "rail"; acts: Booking[]; open: () => void }) {
  const live = acts.filter(act => !act.cancelled);
  const confirmed = live.filter(act => act.confirmedAt).length;
  const starts = live.map(act => showTimes(act)?.start).filter(Boolean).sort();
  const ends = live.map(act => showTimes(act)?.end).filter(Boolean).sort();
  return <section className="desk-portal-card tonight-card" data-placement={placement} aria-labelledby={id}>
    <header>
      <h2 id={id}>Tonight</h2>
      {starts.length > 0 && <p>{starts[0]}{ends.length ? " to " + ends.at(-1) : ""}</p>}
    </header>
    <ol className="tonight-card-acts">{acts.map(act => <li key={act.id} data-state={act.cancelled ? "cancelled" : act.confirmedAt ? "done" : undefined}>
      <time>{showTimes(act)?.start || "TBC"}</time><strong>{act.act}</strong>
      <small>{act.cancelled ? "Cancelled" : act.confirmedAt ? "Confirmed" : ""}</small>
    </li>)}</ol>
    <div className="tonight-card-progress" aria-hidden="true">{live.map(act => <span key={act.id} data-done={act.confirmedAt ? "" : undefined} />)}</div>
    <p className="tonight-card-count">{confirmed} of {live.length} {live.length === 1 ? "act" : "acts"} confirmed</p>
    <button type="button" className="secondary tonight-card-open" onClick={open}>Open running order</button>
  </section>;
}
