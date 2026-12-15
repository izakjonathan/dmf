import type { ReactNode } from "react";
import { date, money, today } from "@/lib/model";
import { lifecycleSteps } from "@/lib/lifecycle";
import { showTimes } from "@/lib/calendar-view";
import { bookingTicketPrice } from "@/lib/booking-changes";
import type { WorkspaceView } from "@/lib/workspace-view";
import { PerformanceOverview, PerformanceTime } from "./PerformanceOverview";

export type RecordBooking = WorkspaceView["bookings"][number];
type Member = RecordBooking["members"][number];

const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
const attendanceLabels = { played: "Played", absent: "Absent", issue: "Performance issue" };

function paymentLabel(status: string) {
  if (["Paid", "Ready to pay", "Exception resolved", "Cancelled"].includes(status)) return status;
  return "On hold";
}

export function BookingRecord({
  booking, workflowText, primary, tools, paidDates, signedContracts, onViewContract, onReviewException, canReviewException, primaryExceptionId, contractBusy, inline = false,
}: {
  booking: RecordBooking;
  workflowText: string | null;
  primary: ReactNode;
  tools: ReactNode;
  paidDates: ReadonlyMap<string, string>;
  signedContracts: ReadonlySet<string>;
  onViewContract?: (id: string) => void;
  onReviewException: (member: Member, trigger: HTMLButtonElement) => void;
  canReviewException: (member: Member) => boolean;
  primaryExceptionId?: string;
  contractBusy: boolean;
  inline?: boolean;
}) {
  const performance = booking.performance;
  const complete = booking.workflow.label === "Complete";
  const latestPayment = [...paidDates.values()].sort().at(-1);
  const memberContracts = booking.members.flatMap((member) =>
    member.signed && member.contractId && signedContracts.has(member.contractId) ? [member.contractId] : [],
  );
  const secondaryCopies = !complete || memberContracts.length > 1;
  const ticketPrice = inline ? bookingTicketPrice(booking) : undefined;

  return (
    <article className="booking-act-card performance-record booking-record-page">
      <PerformanceOverview booking={booking} titleAs={inline ? "h2" : "h1"} showTime={false} />
      <ol className="stage-track" aria-label="Booking progress">
        {lifecycleSteps(booking, today()).map((step) => (
          <li key={step.label} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
            <span className="stage-bar" aria-hidden="true" />
            <span className="stage-label">{step.label}</span>
            {step.state === "done" && <span className="sr-only"> (done)</span>}
          </li>
        ))}
      </ol>
      <div className="booking-record-grid">
        <section className="booking-record-workflow" aria-label="Booking workflow" data-state={booking.workflow.action}
          data-complete={complete || undefined}>
          <h2 className="booking-record-status">{booking.workflow.label}{"payment" in booking.workflow && booking.workflow.payment === "Awaiting payment" ? " · awaiting payment" : ""}</h2>
          {workflowText && <p>{workflowText}</p>}
          {complete && latestPayment && <p className="booking-record-paid-date">
            {paidDates.size > 1 ? "Last payment recorded " : "Paid "}
            <time dateTime={latestPayment}>{shortDate.format(new Date(latestPayment + "T00:00:00Z"))}</time>
          </p>}
          {primary}
          {complete && onViewContract && memberContracts.length === 1 && (
            <button type="button" className="action-primary" aria-haspopup="dialog" disabled={contractBusy}
              onClick={() => onViewContract(memberContracts[0])}>View signed contract</button>
          )}
          {complete && onViewContract && memberContracts.length > 1 && (
            <a className="button action-primary" href="#booking-musicians">View signed contracts</a>
          )}
        </section>
        <section id={inline ? "booking-details" : undefined} className="booking-record-schedule" aria-labelledby="booking-schedule-heading">
          <h2 id="booking-schedule-heading">{inline ? "Booking details" : "Schedule and fee"}</h2>
          <dl className="booking-record-facts">
            <div><dt>Performance</dt><dd><PerformanceTime performance={showTimes(booking)} /></dd></div>
            <div><dt>Fee per musician</dt><dd>{booking.fee > 0 ? money(booking.fee) : "Fee pending"}</dd></div>
            {performance && <div><dt>Sets</dt><dd>{performance.sets} × {performance.minutesPerSet} min</dd></div>}
            <div><dt>Lineup</dt><dd>{booking.expectedMembers > 0
              ? `${booking.members.length} of ${booking.expectedMembers} registered` : "Count pending"}</dd></div>
            {inline && <>
              {date.safeParse(booking.dueOn).success && <div><dt>Payment due</dt>
                <dd><time dateTime={booking.dueOn}>{shortDate.format(new Date(booking.dueOn + "T00:00:00Z"))}</time></dd></div>}
              {ticketPrice !== undefined && <div><dt>Ticket price</dt><dd>{money(Math.round(ticketPrice * 100))}</dd></div>}
              {(booking.contactName || booking.contactEmail) && <div className="booking-contact-fact">
                <dt>Booking contact</dt>
                <dd>
                  {booking.contactName && <span>{booking.contactName}</span>}
                  {booking.contactEmail && <a href={`mailto:${booking.contactEmail}`}>{booking.contactEmail}</a>}
                  {booking.contactPhone && <a href={`tel:${booking.contactPhone.replace(/[^+\d]/g, "")}`}>{booking.contactPhone}</a>}
                </dd>
              </div>}
              {booking.venueNotes && <div className="booking-contact-fact"><dt>Notes for the band</dt><dd>{booking.venueNotes}</dd></div>}
              {performance?.genre && <div><dt>Genre</dt><dd>{performance.genre}</dd></div>}
              {performance?.technicalNotes && <div className="booking-contact-fact"><dt>Technical notes</dt><dd>{performance.technicalNotes}</dd></div>}
              {performance?.requests && <div className="booking-contact-fact"><dt>Requests</dt><dd>{performance.requests}</dd></div>}
            </>}
          </dl>
          {!inline && performance && <details className="booking-record-notes">
            <summary>Production notes</summary>
            <dl className="booking-record-facts">
              {performance.technicalNotes && <div><dt>Technical notes</dt><dd>{performance.technicalNotes}</dd></div>}
              {performance.requests && <div><dt>Requests</dt><dd>{performance.requests}</dd></div>}
            </dl>
          </details>}
        </section>
      </div>
      {(!inline || booking.members.length > 0) && <section className="booking-record-lineup" aria-labelledby="booking-musicians">
        <h2 id="booking-musicians" tabIndex={-1}>Musicians</h2>
        {booking.members.length ? <ul className="booking-record-members">
          {booking.members.map((member) => {
            const paidOn = paidDates.get(member.id);
            const contractId = member.contractId;
            const bothSigned = member.signed && contractId && signedContracts.has(contractId);
            return <li key={member.id}>
              <h3>{member.name}</h3>
              <dl className="booking-record-member-states">
                <div><dt>Attendance</dt><dd>{member.attendance ? attendanceLabels[member.attendance] : "Not recorded"}</dd></div>
                <div><dt>Signature</dt><dd>{bothSigned ? "Both signed" : member.signatureStatus}</dd></div>
                <div><dt>Payment</dt><dd data-paid={member.status === "Paid" || undefined}>{paymentLabel(member.status)}
                  {paidOn && <small><time dateTime={paidOn}>{shortDate.format(new Date(paidOn + "T00:00:00Z"))}</time></small>}
                </dd></div>
              </dl>
              {!inline && member.id !== primaryExceptionId && canReviewException(member) && <button className="action-quiet" type="button" aria-haspopup="dialog"
                onClick={(event) => onReviewException(member, event.currentTarget)}>Review attendance exception</button>}
              {secondaryCopies && bothSigned && contractId && onViewContract && (
                <button className="action-quiet" type="button" aria-haspopup="dialog" disabled={contractBusy}
                  onClick={() => onViewContract(contractId)}>View signed contract</button>
              )}
            </li>;
          })}
        </ul> : <p>No musicians registered yet.</p>}
      </section>}
      {tools}
    </article>
  );
}
