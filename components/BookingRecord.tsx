import type { ReactNode } from "react";
import { money, today } from "@/lib/model";
import { lifecycleSteps } from "@/lib/lifecycle";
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
  booking, workflowText, primary, tools, paidDates, signedContracts, onViewContract, onReviewException, canReviewException, primaryExceptionId, contractBusy,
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
}) {
  const performance = booking.performance;
  const complete = booking.workflow.label === "Complete";
  const latestPayment = [...paidDates.values()].sort().at(-1);
  const memberContracts = booking.members.flatMap((member) =>
    member.signed && member.contractId && signedContracts.has(member.contractId) ? [member.contractId] : [],
  );
  const secondaryCopies = !complete || memberContracts.length > 1;

  return (
    <article className="booking-act-card performance-record booking-record-page">
      <PerformanceOverview booking={booking} titleAs="h1" showTime={false} />
      <ol className="lifecycle" aria-label="Booking progress">
        {lifecycleSteps(booking, today()).map((step) => (
          <li key={step.label} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
            <span className="lifecycle-dot" aria-hidden="true">{step.state === "done" ? "✓" : ""}</span>
            {step.label}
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
        <section className="booking-record-schedule" aria-labelledby="booking-schedule-heading">
          <h2 id="booking-schedule-heading">Schedule and fee</h2>
          <dl className="booking-record-facts">
            <div><dt>Performance</dt><dd><PerformanceTime performance={performance} /></dd></div>
            <div><dt>Fee per musician</dt><dd>{booking.fee > 0 ? money(booking.fee) : "Fee pending"}</dd></div>
            {performance && <div><dt>Sets</dt><dd>{performance.sets} × {performance.minutesPerSet} min</dd></div>}
            <div><dt>Lineup</dt><dd>{booking.expectedMembers > 0
              ? `${booking.members.length} of ${booking.expectedMembers} registered` : "Count pending"}</dd></div>
          </dl>
          {performance && <details className="booking-record-notes">
            <summary>Production notes</summary>
            <dl className="booking-record-facts">
              {performance.getIn && <div><dt>Get-in</dt><dd>{performance.getIn}</dd></div>}
              <div><dt>Soundcheck</dt><dd>{performance.soundcheck === "No" ? "No" : performance.soundcheckTime || "Time pending"}</dd></div>
              {performance.technicalNotes && <div><dt>Technical notes</dt><dd>{performance.technicalNotes}</dd></div>}
              {performance.requests && <div><dt>Requests</dt><dd>{performance.requests}</dd></div>}
            </dl>
          </details>}
        </section>
      </div>
      <section className="booking-record-lineup" aria-labelledby="booking-musicians">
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
              {member.id !== primaryExceptionId && canReviewException(member) && <button className="action-quiet" type="button" aria-haspopup="dialog"
                onClick={(event) => onReviewException(member, event.currentTarget)}>Review attendance exception</button>}
              {secondaryCopies && bothSigned && contractId && onViewContract && (
                <button className="action-quiet" type="button" aria-haspopup="dialog" disabled={contractBusy}
                  onClick={() => onViewContract(contractId)}>View signed contract</button>
              )}
            </li>;
          })}
        </ul> : <p>No musicians registered yet.</p>}
      </section>
      {tools}
    </article>
  );
}
