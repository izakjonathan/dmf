"use client";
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
    a.date.localeCompare(b.date) || (a.performance?.start || "99:99").localeCompare(b.performance?.start || "99:99")).slice(0, 4);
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
  const tonight = [...showsToday].sort((a, b) => (a.performance?.start || "99:99").localeCompare(b.performance?.start || "99:99"));
  const nextShow = upcoming[0];
  const monthDay = Number(day.slice(8, 10));
  const reportingSeason = monthDay >= 25 || monthDay <= 5 || ["01", "07"].includes(day.slice(5, 7));
  const pipeline = filters.slice(1).map(label => ({ label, count: listed.filter(item => area(item) === label).length }));

  return <section className="desk-overview" aria-label="Venue overview">
    <header className="desk-overview-heading">
      <p className="desk-overview-date">{fullDate.format(dateValue(day))} · {workspace.venue?.name || "Your venue"}</p>
      <label className="desk-period">Payment month<select value={period} onChange={(e) => setPeriod(e.target.value)}>
        {months.map(m => <option key={m} value={m}>{monthFormat.format(dateValue(m + "-01"))}</option>)}
      </select></label>
    </header>
    <section className="desk-portal-card desk-today" aria-labelledby="desk-today">
      <header>
        <div><h2 id="desk-today">{tonight.length ? `Today · ${tonight.length} ${tonight.length === 1 ? "act" : "acts"}` : "No shows today"}</h2>
          <p>{tonight.length ? "What each act is waiting on" : nextShow ? `Next up: ${shortDate(nextShow.date)} · ${nextShow.act}` : "Nothing is scheduled"}</p></div>
        <button type="button" className="action-quiet" onClick={() => navigate("Calendar")}>Calendar →</button>
      </header>
      {tonight.length > 0 && <ul className="desk-today-list">{tonight.map(booking => {
        const item = queue.find(entry => entry.booking.id === booking.id);
        return <li key={booking.id}>
          <time>{booking.performance?.start || "–"}</time>
          <span className="desk-today-act"><strong>{booking.act}</strong>
            <small>{item ? (item.detail || item.title) : "Nothing blocking"}</small></span>
          <span className="desk-status" data-tone={item ? (urgency(item, day) === 0 ? "late" : "today") : "ok"}>{booking.workflow.label}</span>
          {item ? <a className="desk-action-link" href={href(item.href)}>{item.cta || "Review booking"} →</a>
            : <a className="desk-action-link" href={href(bookingDestination(booking.id))}>Open →</a>}
        </li>;
      })}</ul>}
    </section>
    <div className="desk-metrics">
      <article><span>Needs a venue action</span><strong>{queue.length}</strong><small>{oldestDays > 0 ? `Oldest overdue ${oldestDays} ${oldestDays === 1 ? "day" : "days"}` : `${waiting} waiting on a reply or show date`}</small></article>
      <button type="button" onClick={() => navigate("Calendar")}><span>Shows today</span><strong>{showsToday.length}</strong><small>Open Calendar →</small></button>
      <button type="button" onClick={() => navigate("Payments")}><span>Ready to pay</span><strong>{money(readyAmount)}</strong><small>{ready.length} {ready.length === 1 ? "fee" : "fees"} ready →</small></button>
      <button type="button" onClick={() => navigate("Reports")}><span>Net paid · {monthFormat.format(dateValue(period + "-01"))}</span><strong>{money(paid)}</strong><small>{trend === null ? "By actual payment date" : `${trend >= 0 ? "▲" : "▼"} ${Math.abs(trend)}% vs ${monthFormat.format(dateValue(previousMonth + "-01"))}`} →</small></button>
    </div>
    <div className="desk-overview-grid">
      <div className="desk-overview-column">
        <section className="desk-portal-card" aria-labelledby="desk-attention">
          <header><div><h2 id="desk-attention">{todayIds.size ? "Other actions" : "Needs attention"}</h2><p>{todayIds.size ? "Everything outside today’s shows" : "Next actions for the venue"}</p></div><button type="button" className="action-quiet" onClick={() => navigate("Bookings")}>All bookings →</button></header>
          <div className="desk-queue-filters" aria-label="Action filters">
            {filters.map(label => <button key={label} type="button" aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}
          </div>
          {visible.length ? <div className="desk-table-overflow"><table className="desk-action-table">
            <thead><tr><th scope="col">Booking</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Next action</th></tr></thead>
            <tbody>{visible.map(item => {
              const due = dueOn(item);
              const rank = urgency(item, day);
              const tone = rank === 0 ? "late" : rank === 1 ? "today" : "normal";
              return <tr key={item.booking.id} data-selected={selectedId === item.booking.id || undefined}>
                <td><button className="desk-record-select" type="button" aria-pressed={selectedId === item.booking.id} onClick={() => setSelectedId(item.booking.id)}><strong>{item.booking.act}</strong><small>{shortDate(item.booking.date)}{item.booking.performance?.start && " · " + item.booking.performance.start}</small></button></td>
                <td><span className="desk-status" data-tone={tone}>{item.title}</span></td>
                <td>{tone === "late" ? "Overdue" : tone === "today" ? "Today" : shortDate(due)}</td>
                <td><a className="desk-action-link" href={href(item.href)}>{item.cta || "Review booking"} →</a></td>
              </tr>;
            })}</tbody>
          </table></div> : <p className="desk-empty">{queue.length > listed.length ? "Nothing else needs the venue. Today’s acts are listed above." : "No venue action is due in this view."}</p>}
        </section>
        <section className="desk-portal-card" aria-labelledby="desk-pipeline">
          <header><div><h2 id="desk-pipeline">Booking pipeline</h2><p>Venue actions by stage</p></div></header>
          <div className="desk-pipeline">{pipeline.map(({ label, count }) => <button key={label} type="button" onClick={() => setFilter(label)}><strong>{count}</strong><span>{label}</span></button>)}</div>
        </section>
      </div>
      <div className="desk-overview-column">
        {snapshot.mailQueue && <EmailDelivery status={snapshot.mailQueue} accept={accept} />}
        {selection ? <section className="desk-portal-card desk-inspector" aria-label="Booking inspector">
          <header><div><small>Booking details</small><h2>{selection.act}</h2></div><button type="button" className="action-quiet" aria-label="Close booking inspector" onClick={() => setSelectedId("")}>×</button></header>
          <dl><div><dt>Performance</dt><dd>{shortDate(selection.date)} · {selection.performance?.start || "Time pending"}</dd></div><div><dt>Lineup</dt><dd>{selection.members.length} of {selection.expectedMembers}</dd></div><div><dt>Fee per musician</dt><dd>{money(selection.fee)}</dd></div><div><dt>Status</dt><dd>{selection.workflow.label}</dd></div></dl>
          {currentAction && <p className="desk-inspector-detail">{currentAction.detail}</p>}
          <div className="desk-inspector-actions">
            {currentAction && <a className="button action-primary" href={href(currentAction.href)}>{currentAction.cta || "Review booking"}</a>}
            <a className="action-quiet" href={href(bookingDestination(selection.id))}>Full booking →</a>
          </div>
        </section> : <section className="desk-portal-card" aria-labelledby="desk-schedule">
          <header><div><h2 id="desk-schedule">Coming up</h2><p>Copenhagen time</p></div><button type="button" className="action-quiet" onClick={() => navigate("Calendar")}>Calendar →</button></header>
          {upcoming.length ? <ul className="desk-schedule">{upcoming.map(booking => <li key={booking.id}><button type="button" onClick={() => setSelectedId(booking.id)}>
            <time dateTime={booking.date}>{shortDate(booking.date)}</time><span><strong>{booking.act}</strong><small>{booking.performance?.start || "Time pending"} · {booking.workflow.label}</small></span><span aria-hidden="true">→</span>
          </button></li>)}</ul> : <p className="desk-empty">No upcoming shows.</p>}
        </section>}
        {reportingSeason && <section className="desk-portal-card" aria-labelledby="desk-reporting">
          <header><div><h2 id="desk-reporting">Reporting to review</h2><p>Review before filing</p></div></header>
          <div className="desk-report-links">
            <button type="button" onClick={() => navigate("Tax reporting")}><strong>eIndkomst</strong><small>Review recorded honoraria and prepare an upload file</small></button>
            <button type="button" onClick={() => navigate("Reports")}><strong>Payment and grant reports</strong><small>Reconcile payments and review authority templates</small></button>
          </div>
        </section>}
      </div>
    </div>
  </section>;
}
