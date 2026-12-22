"use client";

import { useState, type ReactNode } from "react";
import { money } from "@/lib/model";
import { showTimes } from "@/lib/calendar-view";
import { bookingTicketPrice } from "@/lib/booking-changes";
import type { RecordBooking } from "./BookingRecord";
import { StageArt } from "./StageArt";

type Member = RecordBooking["members"][number];
type TileState = "done" | "current" | "todo" | "off";

export type DashboardPanel = { id: string; label: string; badge?: string; attention?: boolean; hidden?: boolean; content: ReactNode };
export type DashboardMenuItem = { label: string; panel?: string; href?: string };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const isDay = (value?: string): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
const day = (value: string) => new Date(value.slice(0, 10) + "T12:00:00Z");
const kroner = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");

/** The same booking always gets the same turn of the picture. */
const turnOf = (id: string) => [...id].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 3;

/** How far each of the four steps has come, worked out from the booking alone. */
export function dashboardTiles(booking: RecordBooking, today: string) {
  const members = booking.members;
  const signed = members.filter((member) => member.signed).length;
  const paidMembers = members.filter((member) => member.status === "Paid");
  const paid = paidMembers.reduce((sum, member) => sum + member.amount, 0);
  const total = members.length ? members.reduce((sum, member) => sum + member.amount, 0) : booking.fee * booking.expectedMembers;
  const done = [
    !booking.tentative && members.length >= booking.expectedMembers && members.length > 0 && Boolean(booking.performance),
    members.length > 0 && signed === members.length,
    Boolean(booking.confirmedAt),
    members.length > 0 && members.every((member) => member.status === "Paid" || member.status === "Cancelled"),
  ];
  const current = done.findIndex((value) => !value);
  const state = (index: number): TileState =>
    booking.cancelled ? "off" : done[index] ? "done" : index === current ? "current" : "todo";
  return { signed, paid, total, state };
}

function StateWord({ state, children }: { state: TileState; children: ReactNode }) {
  if (!children) return null;
  return <span className="dash-state" data-state={state}><span className="dash-dot" aria-hidden="true" />{children}</span>;
}

function Mark({ value, label }: { value: "yes" | "no" | "warn"; label: string }) {
  if (value === "yes") return <span className="dash-mark" role="img" aria-label={label}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
  </span>;
  if (value === "warn") return <span className="dash-mark" data-tone="warn">{label}</span>;
  return <span className="dash-mark" data-tone="open" role="img" aria-label={label}><span className="dash-dot" aria-hidden="true" /></span>;
}

const signatureProblems = new Set(["Expired", "Revoked", "Email failed", "Email blocked", "Send unconfirmed"]);

/** One booking as a small dashboard: next step, four step tiles, musicians, notes, and the rest behind shortcuts. */
export function BookingDashboard({
  booking, today, next, attention, cprMissing, notesEditor, canEditNotes, panels, menu,
}: {
  booking: RecordBooking;
  today: string;
  next: { text: string | null; label?: string; primary: ReactNode; panel?: string };
  attention?: ReactNode;
  cprMissing: (member: Member) => boolean;
  notesEditor: ReactNode;
  canEditNotes: boolean;
  panels: DashboardPanel[];
  menu: DashboardMenuItem[];
}) {
  const [open, setOpen] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const { signed, paid, total, state } = dashboardTiles(booking, today);
  const times = showTimes(booking);
  const performance = booking.performance;
  const ticketPrice = bookingTicketPrice(booking);
  const ticketsSold = booking.operations?.ticketsSold;
  const panel = panels.find((item) => item.id === open);
  const fromBand = [performance?.genre, performance?.technicalNotes, performance?.requests].filter(Boolean).join("\n\n");
  const showPanel = (id: string) => setOpen((current) => (current === id ? "" : id));
  const nextStep = booking.cancelled ? "Cancelled" : booking.workflow.label;
  const needsYou = booking.workflow.action !== "none" && booking.workflow.action !== "book" && !booking.cancelled;

  return (
    <article className="booking-dashboard" aria-labelledby={"dash-title-" + booking.id}>
      <header className="today-stage dash-stage">
        <StageArt scene="booking" turn={turnOf(booking.id)} />
        <div className="dash-top">
          <p className="stage-when desk-glass">
            {isDay(booking.date) ? longDate.format(day(booking.date)) : "Date to be agreed"}
            {times?.start && <>, {times.start}{times.end && ` to ${times.end}`}</>}
          </p>
          {menu.length > 0 && <details className="dash-menu">
            <summary aria-label="More booking actions">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></svg>
            </summary>
            <ul>
              {menu.map((item) => <li key={item.label}>
                {item.href
                  ? <a href={item.href}>{item.label}</a>
                  : <button type="button" onClick={(event) => {
                    event.currentTarget.closest("details")?.removeAttribute("open");
                    if (item.panel) setOpen(item.panel);
                  }}>{item.label}</button>}
              </li>)}
            </ul>
          </details>}
        </div>
        <section className="stage-panel desk-glass" data-tone={needsYou ? "you" : "wait"} aria-labelledby={"dash-next-" + booking.id}>
          <div>
            <h2 id={"dash-title-" + booking.id}>{booking.act}</h2>
            <p id={"dash-next-" + booking.id} className="dash-next-label">{next.label || nextStep}</p>
            {next.text && <p className="dash-next-text">{next.text}</p>}
          </div>
          <div className="stage-actions">
            {next.panel
              ? <button type="button" className="action-primary" aria-expanded={open === next.panel} onClick={() => setOpen(next.panel!)}>
                {panels.find((item) => item.id === next.panel)?.label ?? "Open"}
              </button>
              : next.primary}
          </div>
        </section>
      </header>

      {attention && <div className="dash-attention">{attention}</div>}

      <ul className="dash-tiles" aria-label="Booking at a glance">
        <li className="dash-tile" data-state={state(0)}>
          <p className="dash-tile-head">Request <StateWord state={state(0)}>{booking.tentative ? "Pencilled" : state(0) === "done" ? "Done" : state(0) === "current" ? "Now" : ""}</StateWord></p>
          <p className="dash-big">{booking.members.length}<small> / {booking.expectedMembers || "?"} joined</small></p>
          <span className="dash-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, booking.expectedMembers ? (booking.members.length / booking.expectedMembers) * 100 : 0)}%` }} /></span>
          <p className="dash-sub">{booking.contactName ? <>Contact {booking.contactName}</> : booking.contactEmail || "No contact yet"}</p>
        </li>
        <li className="dash-tile" data-state={state(1)}>
          <p className="dash-tile-head">Contract <StateWord state={state(1)}>{state(1) === "done" ? "Done" : state(1) === "current" ? "Now" : ""}</StateWord></p>
          <p className="dash-big">{signed}<small> / {booking.members.length || booking.expectedMembers || 0} signed</small></p>
          <span className="dash-meter" aria-hidden="true"><i style={{ width: `${booking.members.length ? (signed / booking.members.length) * 100 : 0}%` }} /></span>
          <p className="dash-sub">{booking.approvedVersion === booking.version && booking.approvedAt
            ? <>You signed {shortDate.format(new Date(booking.approvedAt))}</>
            : booking.companyFirst ? "You sign first" : "Not started"}</p>
        </li>
        <li className="dash-tile" data-state={state(2)}>
          <p className="dash-tile-head">Show <StateWord state={state(2)}>{state(2) === "done" ? "Done" : booking.date === today ? "Tonight" : isDay(booking.date) ? weekday.format(day(booking.date)) : ""}</StateWord></p>
          <p className="dash-big">{times?.start || "—"}</p>
          <span className="dash-meter" aria-hidden="true"><i style={{ width: booking.confirmedAt ? "100%" : "0%" }} /></span>
          <p className="dash-sub">{ticketsSold !== undefined
            ? `${ticketsSold} tickets sold`
            : [performance && `${performance.sets} × ${performance.minutesPerSet} min`, ticketPrice !== undefined && `${money(Math.round(ticketPrice * 100))} ticket`].filter(Boolean).join(" · ") || "Times not set"}</p>
        </li>
        <li className="dash-tile" data-state={state(3)}>
          <p className="dash-tile-head">Payment <StateWord state={state(3)}>{state(3) === "done" ? "Done" : isDay(booking.dueOn) ? shortDate.format(day(booking.dueOn)) : ""}</StateWord></p>
          <p className="dash-big">{kroner(paid)}<small> kr. paid</small></p>
          <span className="dash-meter" aria-hidden="true"><i style={{ width: `${total ? Math.min(100, (paid / total) * 100) : 0}%` }} /></span>
          <p className="dash-sub">{booking.fee > 0 ? <>of {money(total)} · {kroner(booking.fee)} each</> : "Fee to be agreed"}</p>
        </li>
      </ul>

      <section className="dash-card dash-musicians" aria-labelledby={"dash-musicians-" + booking.id}>
        <h3 id={"dash-musicians-" + booking.id}>Musicians</h3>
        {booking.members.length ? <table>
          <thead><tr>
            <th scope="col">Name</th><th scope="col">Joined</th><th scope="col">Signed</th><th scope="col">Played</th><th scope="col">Paid</th>
          </tr></thead>
          <tbody>
            {booking.members.map((member) => {
              const problem = signatureProblems.has(member.signatureStatus) ? member.signatureStatus : undefined;
              return <tr key={member.id}>
                <th scope="row">{member.name}
                  {cprMissing(member) && <small data-tone="warn">CPR missing</small>}
                  {problem && <small data-tone="warn">Contract: {problem.toLowerCase()}</small>}
                </th>
                <td><Mark value="yes" label="Joined" /></td>
                <td><Mark value={member.signed ? "yes" : "no"} label={member.signed ? "Signed" : member.signatureStatus} /></td>
                <td>{member.attendance === "played" ? <Mark value="yes" label="Played" />
                  : member.attendance === "absent" ? <Mark value="warn" label="Absent" />
                  : member.attendance === "issue" ? <Mark value="warn" label="Issue" />
                  : <Mark value="no" label="Not recorded" />}</td>
                <td><Mark value={member.status === "Paid" ? "yes" : "no"} label={member.status === "Paid" ? "Paid" : member.status} /></td>
              </tr>;
            })}
          </tbody>
        </table> : <p className="dash-empty">{booking.tentative ? "The band is invited once you confirm the booking." : "No one has joined yet. Share the sign-up link with the band."}</p>}
      </section>

      <section className="dash-card dash-notes" aria-labelledby={"dash-notes-" + booking.id}>
        <div className="dash-card-head">
          <h3 id={"dash-notes-" + booking.id}>Notes</h3>
          {canEditNotes && <button type="button" className="link" aria-expanded={editingNotes} onClick={() => setEditingNotes((value) => !value)}>
            {editingNotes ? "Close" : "Edit notes for the band"}
          </button>}
        </div>
        {editingNotes ? notesEditor : <div className="dash-notes-grid">
          <div><p className="dash-label">To the band</p><p className="dash-note">{booking.venueNotes || "No notes yet."}</p></div>
          <div><p className="dash-label">From the band</p><p className="dash-note">{fromBand || "Nothing yet."}</p></div>
        </div>}
      </section>

      {panels.some((item) => !item.hidden) && <nav className="dash-shortcuts" aria-label="More about this booking">
        {panels.filter((item) => !item.hidden).map((item) => <button key={item.id} type="button" className="dash-shortcut" aria-expanded={open === item.id}
          aria-controls={"dash-panel-" + booking.id} onClick={() => showPanel(item.id)}>
          {item.label}{item.badge && <small>{item.badge}</small>}
          {item.attention && <span className="booking-mail-marker" aria-hidden="true" />}
          {item.attention && <span className="sr-only"> (needs attention)</span>}
        </button>)}
      </nav>}
      {panel && <section id={"dash-panel-" + booking.id} className="dash-card dash-panel" aria-label={panel.label}>
        <div className="dash-card-head">
          <h3>{panel.label}</h3>
          <button type="button" className="link" onClick={() => setOpen("")}>Close</button>
        </div>
        {panel.content}
      </section>}
    </article>
  );
}
