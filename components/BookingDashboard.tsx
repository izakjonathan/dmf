"use client";

import { useState, type ReactNode } from "react";
import { money } from "@/lib/model";
import { showTimes } from "@/lib/calendar-view";
import { bookingTicketPrice } from "@/lib/booking-changes";
import type { RecordBooking } from "./BookingRecord";
import { BandPicture } from "./BandPicture";

type Member = RecordBooking["members"][number];
type TileState = "done" | "current" | "todo" | "off";

export type DashboardPanel = { id: string; label: string; value?: string; attention?: boolean; hidden?: boolean; content: ReactNode };
export type DashboardMenuItem = { label: string; panel?: string; href?: string };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const isDay = (value?: string): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
const day = (value: string) => new Date(value.slice(0, 10) + "T12:00:00Z");
const kroner = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");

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

const stateNames = { done: "Done", current: "Now", todo: "To do", off: "Cancelled" } as const;

function StepMark({ state }: { state: TileState }) {
  return <span className="dash-step-mark"><span className="sr-only">{stateNames[state]}: </span>
    {state === "done" && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
  </span>;
}

function Mark({ value, label }: { value: "yes" | "no" | "warn"; label: string }) {
  if (value === "yes") return <span className="dash-mark" role="img" aria-label={label}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
  </span>;
  if (value === "warn") return <span className="dash-mark" data-tone="warn">{label}</span>;
  return <span className="dash-mark" data-tone="open" role="img" aria-label={label}><span className="dash-dot" aria-hidden="true" /></span>;
}

const signatureProblems = new Set(["Expired", "Revoked", "Email failed", "Email blocked", "Send unconfirmed"]);

/** One booking as a small dashboard: what happens next, the four steps, musicians, notes, and the rest in a list that opens in place. */
export function BookingDashboard({
  booking, today, next, attention, problem = false, share, cprMissing, notesEditor, canEditNotes, panels, menu,
}: {
  booking: RecordBooking;
  today: string;
  next: { text: string | null; label?: string; primary: ReactNode; panel?: string };
  attention?: ReactNode;
  /** Something went wrong and the venue has to look at it. */
  problem?: boolean;
  /** The button that copies the sign-up link, while musicians can still join. */
  share?: ReactNode;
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
  const fromBand = [performance?.genre, performance?.technicalNotes, performance?.requests].filter(Boolean).join("\n\n");
  const more = panels.filter((item) => !item.hidden || item.id === open);
  /** Opens a row further down from a button above it, and brings it into view. */
  const reveal = (id: string) => {
    setOpen(id);
    requestAnimationFrame(() => document.getElementById(`dash-row-${booking.id}-${id}`)?.scrollIntoView({ block: "nearest" }));
  };
  const nextStep = booking.cancelled ? "Cancelled" : booking.workflow.label;
  const people = booking.members.length || booking.expectedMembers;
  const of = (count: number, total: number, word: string) => total ? `${count} of ${total} ${word}` : `${count} ${word}`;
  const steps = [
    { name: "Request", value: booking.tentative ? "Not confirmed" : of(booking.members.length, booking.expectedMembers, "joined"),
      detail: booking.contactName ? `Contact ${booking.contactName}` : booking.contactEmail || "No contact yet" },
    { name: "Contract", value: of(signed, people, "signed"),
      detail: booking.approvedVersion === booking.version && booking.approvedAt
        ? `You signed ${shortDate.format(new Date(booking.approvedAt))}`
        : booking.companyFirst ? "You sign first" : "Not started" },
    { name: "Show", value: booking.confirmedAt ? "Recorded" : booking.date === today ? "Tonight" : isDay(booking.date) ? shortDay.format(day(booking.date)) : "No date",
      detail: [performance && `${performance.sets} × ${performance.minutesPerSet} min`,
        ticketsSold !== undefined ? `${ticketsSold} tickets sold` : ticketPrice === 0 ? "Free entry" : ticketPrice !== undefined && `${money(Math.round(ticketPrice * 100))} ticket`,
      ].filter(Boolean).join(", ") || "Times not set" },
    { name: "Payment", value: booking.fee > 0 ? `${kroner(paid)} of ${money(total)}` : "Fee to be agreed",
      detail: [booking.fee > 0 && `${money(booking.fee)} each`, state(3) !== "done" && isDay(booking.dueOn) && `pay by ${shortDate.format(day(booking.dueOn))}`]
        .filter(Boolean).join(", ") },
  ];
  const needsYou = booking.workflow.action !== "none" && booking.workflow.action !== "book" && !booking.cancelled;

  return (
    <article className="booking-dashboard" aria-labelledby={"dash-title-" + booking.id}>
      <header className="today-stage dash-stage">
        <BandPicture booking={booking} />
        <div className="dash-top">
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
                    if (item.panel) reveal(item.panel);
                  }}>{item.label}</button>}
              </li>)}
            </ul>
          </details>}
        </div>
        <div className="stage-panel desk-glass"><div>
          <h2 id={"dash-title-" + booking.id}>{booking.act}</h2>
          <p>{isDay(booking.date) ? longDate.format(day(booking.date)) : "Date to be agreed"}
            {times?.start && <>, {times.start}{times.end && times.end !== times.start && ` to ${times.end}`}</>}</p>
        </div></div>
      </header>

      <div className="dash-body">
      <div className="dash-column">
      <section className="dash-next" data-tone={problem ? "problem" : needsYou ? "you" : "wait"} aria-labelledby={"dash-next-" + booking.id}>
        <h3 id={"dash-next-" + booking.id}>{next.label || nextStep}</h3>
        {next.text && <p className="dash-next-text">{next.text}</p>}
        {attention}
        {(next.panel || next.primary) && <div className="stage-actions">
          {next.panel
            ? <button type="button" className="action-primary" aria-expanded={open === next.panel} onClick={() => reveal(next.panel!)}>
              {panels.find((item) => item.id === next.panel)?.label ?? "Open"}
            </button>
            : next.primary}
        </div>}
      </section>

      <ol className="dash-steps" aria-label="Booking at a glance">
        {steps.map(({ name, value, detail }, index) => <li key={name} data-state={state(index)}>
          <StepMark state={state(index)} />
          <p><strong>{name}</strong><small>{detail}</small></p>
          <p className="dash-value">{value}</p>
        </li>)}
      </ol>
      </div>

      <div className="dash-column">
      <section className="dash-card dash-musicians" aria-labelledby={"dash-musicians-" + booking.id}>
        <div className="dash-card-head">
          <h3 id={"dash-musicians-" + booking.id}>Musicians</h3>
          {!booking.tentative && booking.members.length < (booking.expectedMembers || 1) && share}
        </div>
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
        </table> : <p className="dash-empty">{booking.tentative ? "The band is invited once you confirm the booking."
          : share ? "No one has joined yet. Share the sign-up link with the band." : "No one has joined."}</p>}
      </section>

      <section className="dash-card dash-notes" aria-labelledby={"dash-notes-" + booking.id}>
        <div className="dash-card-head">
          <h3 id={"dash-notes-" + booking.id}>Notes</h3>
          {canEditNotes && <button type="button" className="link" aria-expanded={editingNotes} onClick={() => setEditingNotes((value) => !value)}>
            {editingNotes ? "Close" : booking.venueNotes ? "Edit note to the band" : "Add note to the band"}
          </button>}
        </div>
        {editingNotes ? notesEditor : booking.venueNotes || fromBand ? <dl className="dash-notes-list">
          {booking.venueNotes && <div><dt>To the band</dt><dd>{booking.venueNotes}</dd></div>}
          {fromBand && <div><dt>From the band</dt><dd>{fromBand}</dd></div>}
        </dl> : <p className="dash-empty">No notes yet.</p>}
      </section>

      {more.length > 0 && <ul className="dash-more" aria-label="More about this booking">
        {more.map((item) => <li key={item.id} id={`dash-row-${booking.id}-${item.id}`}>
          <button type="button" className="dash-row" aria-expanded={open === item.id} aria-controls={`dash-panel-${booking.id}-${item.id}`}
            onClick={() => setOpen((current) => (current === item.id ? "" : item.id))}>
            <span>{item.label}</span>
            {item.attention && <><span className="booking-mail-marker" aria-hidden="true" /><span className="sr-only">needs attention</span></>}
            {item.value && <small>{item.value}</small>}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {open === item.id && <div id={`dash-panel-${booking.id}-${item.id}`} className="dash-panel">{item.content}</div>}
        </li>)}
      </ul>}
      </div>
      </div>
    </article>
  );
}
