"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { bookingSteps } from "@/lib/booking-steps";
import { bookingDestination, workflowLabel } from "@/lib/workflow-copy";
import { money } from "@/lib/basics";
import { showTimes } from "@/lib/calendar-view";
import { bookingTicketPrice } from "@/lib/booking-change-rules";
import type { WorkspaceView } from "@/lib/workspace-view";
import { request, type Account } from "./BookingParts";
import { chevron, type CalmStatus } from "./CalmBookings";
import { RowFold } from "./RowFold";
import { memberContract, signatureProblems } from "./CalmContracts";
import { hasDetails } from "./PayAct";
import { FactRow, PersonRow, ShowHead, StepBar } from "./ShowCard";
import { dayMonth, isDay, noon, shortDay } from "@/lib/day-format";

type RecordBooking = WorkspaceView["bookings"][number];
type Member = RecordBooking["members"][number];

export type DashboardPanel = { id: string; label: string; value?: string; attention?: boolean; hidden?: boolean; /** Needs the full width, so it opens as a card of its own under the others. */ wide?: boolean; content: ReactNode };
export type DashboardMenuItem = { label: string; panel?: string; href?: string };

const day = (value: string) => noon(value.slice(0, 10));

/** One booking as a small dashboard: what happens next, the four steps, musicians, notes, and the rest in boxes that open in place. */
export function BookingDashboard({
  booking, today, next, attention, problem = false, cprMissing, notesEditor, canEditNotes, panels, menu, canView, onView,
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
  /** The musician's signed contract can be opened. */
  canView: (member: Member) => boolean;
  onView: (member: Member) => void;
}) {
  const [open, setOpen] = useState("");
  const [editingNotes, setEditingNotes] = useState(false);
  const { states, signed, needed, paid, due, total } = bookingSteps(booking);
  const times = showTimes(booking);
  const [who, setWho] = useState("");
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
  // Each musician's row says the fee. This line has what they get together, and by when.
  const by = isDay(booking.dueOn) ? `, by ${dayMonth.format(day(booking.dueOn))}` : "";
  const fees = booking.fee > 0 && !booking.cancelled && booking.workflow.action !== "pay" && states[3] !== "done" &&
    (booking.members.length ? money(total) + by : `${money(booking.fee)} per musician`);
  const ticket = ticketsSold === undefined && ticketPrice !== undefined && !panels.some((item) => item.id === "tickets") &&
    (ticketPrice === 0 ? "Free entry" : money(Math.round(ticketPrice * 100)));
  // Whether the bank details are there is only worth asking about when a fee is ready to be paid.
  const waitingForMoney = booking.members.filter((member) => member.status === "Ready to pay").map(({ id }) => id).join(":");
  const [accounts, setAccounts] = useState<Account[]>();
  useEffect(() => {
    setAccounts(undefined);
    if (!waitingForMoney) return;
    let left = false;
    request(undefined, "?accounts=" + encodeURIComponent(booking.id)).then((found) => { if (!left) setAccounts(found.accounts); }).catch(() => {});
    return () => { left = true; };
  }, [booking.id, waitingForMoney]);
  const noBank = (member: Member) => Boolean(accounts && member.status === "Ready to pay" && !hasDetails(member, accounts.find((account) => account.memberId === member.id)));
  /** The one thing worth knowing about a musician now: what is wrong, or how far they have come. */
  const memberStatus = (member: Member): { kind: CalmStatus; text: string } => {
    if (member.status === "Paid") return { kind: "done", text: "Paid" };
    if (member.exceptionResolution) return { kind: "done", text: "No fee due" };
    if (member.attendance === "absent") return { kind: "problem", text: "Did not play" };
    if (member.attendance === "issue") return { kind: "problem", text: "Attendance issue" };
    if (signatureProblems.has(member.signatureStatus)) return { kind: "problem", text: "Contract: " + member.signatureStatus.toLowerCase() };
    if (cprMissing(member)) return { kind: "problem", text: "CPR missing" };
    if (member.status === "Ready to pay") return noBank(member) ? { kind: "problem", text: "No bank details" } : { kind: "wait", text: "Not paid" };
    return member.signed ? { kind: "done", text: "Signed" } : { kind: "wait", text: memberContract(booking, member) };
  };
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
  /** A box, and after it what it opens, in the full width under its row of boxes. A box alone on its row fills it. */
  const renderRow = (item: DashboardPanel, alone: boolean) => <Fragment key={item.id}><li id={`dash-row-${booking.id}-${item.id}`} data-alone={alone || undefined}>
    <button type="button" aria-expanded={open === item.id} aria-controls={open === item.id ? `dash-panel-${booking.id}-${item.id}` : undefined}
      onClick={() => setOpen((current) => (current === item.id ? "" : item.id))}>
      <span>{item.label}{item.attention && <><span className="booking-mail-marker" aria-hidden="true" /><span className="sr-only"> needs attention</span></>}</span>
      {item.value && <small>{item.value}</small>}
      {chevron("down")}
    </button></li>
    <li className="dash-fold"><RowFold open={open === item.id}>{open === item.id && <div id={`dash-panel-${booking.id}-${item.id}`} className="dash-panel">{item.content}</div>}</RowFold></li>
  </Fragment>;
  const boxes = rows.filter((item) => !item.wide), facts = (fees ? 1 : 0) + (ticket ? 1 : 0), odd = (facts + boxes.length) % 2 === 1;
  const needsYou = booking.workflow.action !== "none" && booking.workflow.action !== "book" && !booking.cancelled;

  return (
    <article className="booking-dashboard" aria-labelledby={"dash-title-" + booking.id}>
      <ShowHead id={"dash-title-" + booking.id} booking={booking} times={times} tools={<>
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
      </>} />

      <div className="dash-body">
      <section className="dash-next" data-tone={problem ? "problem" : needsYou ? "you" : "wait"} aria-labelledby={"dash-next-" + booking.id}>
        <StepBar states={states} values={values} problem={problem} />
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

      {(booking.members.length > 0 || !booking.cancelled) && <section className="dash-people" aria-labelledby={"dash-musicians-" + booking.id}>
        <header>
          <h3 id={"dash-musicians-" + booking.id}>Musicians</h3>
          {booking.members.length > 0 && booking.members.length < booking.expectedMembers && <small>{booking.members.length} of {booking.expectedMembers} joined</small>}
        </header>
        {booking.members.length ? <ul>
          {booking.members.map((member) => <PersonRow key={member.id} name={member.name} about={member.amount > 0 ? money(member.amount) : undefined}
            status={memberStatus(member)} open={who === member.id} onPress={() => setWho((current) => current === member.id ? "" : member.id)}>
            <ul className="fact-rows" aria-label={"About " + member.name}>
              {canView(member) ? <FactRow label="Contract" value={member.signatureStatus} says="View contract" onClick={() => onView(member)} />
                : <FactRow label="Contract" value={memberContract(booking, member)} />}
              {booking.confirmedAt && <FactRow label="Show" value={member.attendance === "played" ? "Played" : member.attendance === "absent" ? "Did not play" : member.attendance === "issue" ? "Attendance issue" : "Not recorded"} />}
              {member.status === "Ready to pay" ? <FactRow label="Payment" value={noBank(member) ? "Bank details missing" : "Not paid"} says="Open in Payments" href={bookingDestination(booking.id, "pay")} />
                : booking.confirmedAt && <FactRow label="Payment" value={member.status} />}
              {member.email && <FactRow label="Email" value={member.email} href={"mailto:" + member.email} />}
            </ul>
          </PersonRow>)}
        </ul> : <p className="dash-empty">{booking.tentative ? "The band is invited once you confirm the booking." : "Nobody has joined yet."}</p>}
      </section>}

      {(rows.length > 0 || fees || ticket) && <ul className="dash-boxes" aria-label="More about this booking">
        {fees && <FactRow label="Fees" value={fees} />}
        {ticket && <FactRow label="Ticket" value={ticket} />}
        {boxes.map((item, index) => renderRow(item, odd && index === boxes.length - 1))}
      </ul>}
      {rows.some((item) => item.wide) && <ul className="dash-boxes dash-wide" aria-label="Opened from the menu">{rows.filter((item) => item.wide).map((item) => renderRow(item, true))}</ul>}
      </div>
    </article>
  );
}
