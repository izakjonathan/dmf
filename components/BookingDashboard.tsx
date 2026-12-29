"use client";

import { useState, type ReactNode } from "react";
import { bookingSteps, stepNames, type StepState } from "@/lib/booking-steps";
import { workflowLabel } from "@/lib/workflow-copy";
import { money } from "@/lib/model";
import { showTimes } from "@/lib/calendar-view";
import { bookingTicketPrice } from "@/lib/booking-changes";
import type { WorkspaceView } from "@/lib/workspace-view";
import { bandPicture } from "@/lib/band-gradient";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";

type RecordBooking = WorkspaceView["bookings"][number];
type Member = RecordBooking["members"][number];

export type DashboardPanel = { id: string; label: string; value?: string; attention?: boolean; hidden?: boolean; content: ReactNode };
export type DashboardMenuItem = { label: string; panel?: string; href?: string };

const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const isDay = (value?: string): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
const day = (value: string) => new Date(value.slice(0, 10) + "T12:00:00Z");

const stateNames = { done: "Done", current: "Now", todo: "To do", missing: "Not finished", off: "Cancelled" } as const;

function StepMark({ state }: { state: StepState }) {
  return <span className="dash-step-mark"><span className="sr-only">{stateNames[state]}: </span>
    {state === "done" && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
    {state === "missing" && <span aria-hidden="true">!</span>}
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
  booking, today, next, attention, problem = false, cprMissing, notesEditor, canEditNotes, panels, menu,
}: {
  booking: RecordBooking;
  today: string;
  next: { text: string | null; label?: string; primary: ReactNode; panel?: string };
  attention?: ReactNode;
  /** Something went wrong and the venue has to look at it. */
  problem?: boolean;
  cprMissing: (member: Member) => boolean;
  notesEditor: ReactNode;
  canEditNotes: boolean;
  panels: DashboardPanel[];
  menu: DashboardMenuItem[];
}) {
  const [open, setOpen] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const { states, signed, needed, paid, due, total } = bookingSteps(booking);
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
  const nextStep = booking.cancelled ? "Cancelled" : workflowLabel(booking.workflow);
  const people = booking.members.length || booking.expectedMembers;
  const of = (count: number, total: number, word: string) => total ? `${count} of ${total} ${word}` : `${count} ${word}`;
  // Until the band has said how many are playing, there is no total to count against.
  const lineupKnown = Boolean(performance);
  const values = [
    booking.tentative ? "Not confirmed" : of(booking.members.length, lineupKnown ? booking.expectedMembers : 0, "joined"),
    booking.confirmedAt && !needed ? "Not needed" : of(signed, needed, "signed"),
    booking.confirmedAt ? "Played" : booking.date === today ? "Tonight" : isDay(booking.date) ? shortDay.format(day(booking.date)) : "No date",
    booking.confirmedAt && !due ? "No fee due" : !(booking.fee > 0) ? "No fee yet"
      : of(paid, booking.confirmedAt ? due : lineupKnown ? Math.max(people, booking.expectedMembers) : 0, "paid"),
  ];
  const facts = [
    booking.fee > 0 && `${money(booking.fee)} per musician`,
    people > 1 && total > 0 && `${money(total)} in all`,
    booking.fee > 0 && states[3] !== "done" && isDay(booking.dueOn) && `pay by ${shortDate.format(day(booking.dueOn))}`,
    ticketsSold === undefined && (ticketPrice === 0 ? "free entry" : ticketPrice !== undefined && `${money(Math.round(ticketPrice * 100))} ticket`),
  ].filter(Boolean).join(", ");
  const notes = [booking.venueNotes, fromBand].filter(Boolean).join(" ");
  const noteList = notes && <dl className="dash-notes-list">
    {booking.venueNotes && <div><dt>To the band</dt><dd>{booking.venueNotes}</dd></div>}
    {fromBand && <div><dt>From the band</dt><dd>{fromBand}</dd></div>}
  </dl>;
  const rows: DashboardPanel[] = [
    ...(notes || canEditNotes ? [{ id: "notes", label: "Notes", value: notes || "Add a note", content: <>
      {noteList}
      {canEditNotes && (editingNotes || !notes ? notesEditor
        : <button type="button" className="desk-soft" onClick={() => setEditingNotes(true)}>{booking.venueNotes ? "Edit note to the band" : "Add note to the band"}</button>)}
    </> }] : []),
    ...more,
  ];
  const needsYou = booking.workflow.action !== "none" && booking.workflow.action !== "book" && !booking.cancelled;

  return (
    <article className="booking-dashboard" aria-labelledby={"dash-title-" + booking.id}>
      <header className="today-stage dash-stage">
        <BandPicture booking={booking} />
        <div className="dash-top">
          {menu.length > 0 && <details className="dash-menu">
            <summary className="glass" aria-label="More booking actions">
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
        <StageGlass picture={bandPicture(booking)} className="stage-panel"><div>
          <h2 id={"dash-title-" + booking.id}>{booking.act}</h2>
          <p>{isDay(booking.date) ? longDate.format(day(booking.date)) : "Date to be agreed"}
            {times?.start && <>, {times.start}{times.end && times.end !== times.start && ` to ${times.end}`}</>}</p>
        </div></StageGlass>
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

      <div className="dash-progress">
        <ol className="dash-steps" aria-label="Booking at a glance">
          {stepNames.map((name, index) => <li key={name} data-state={states[index]} data-tone={problem ? "problem" : undefined}>
            <StepMark state={states[index]} />
            <strong>{name}</strong><small>{values[index]}</small>
          </li>)}
        </ol>
        {facts && <p className="dash-facts">{facts}</p>}
      </div>
      </div>

      <div className="dash-column">
      <section className="dash-card dash-musicians" aria-labelledby={"dash-musicians-" + booking.id}>
        <div className="dash-card-head">
          <h3 id={"dash-musicians-" + booking.id}>Musicians</h3>
          {!booking.tentative && booking.members.length < (booking.expectedMembers || 1) && !booking.members.length && <small>Nobody has joined yet</small>}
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
        </table> : booking.tentative && <p className="dash-empty">The band is invited once you confirm the booking.</p>}
      </section>

      {rows.length > 0 && <ul className="dash-more" aria-label="More about this booking">
        {rows.map((item) => <li key={item.id} id={`dash-row-${booking.id}-${item.id}`}>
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
