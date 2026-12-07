"use client";

import type { ReactNode } from "react";

import type { CalendarBooking } from "@/lib/calendar-view";
import { ShowFacts, ShowTiming, showNameSize } from "./ShowFacts";

const dateHeading = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
export function PerformanceOverview({
  booking,
  linked,
  confirmHref,
  onMailIssue,
  mailIssue,
  action,
  handoff,
}: {
  booking: CalendarBooking;
  linked: boolean;
  confirmHref: string;
  onMailIssue: (trigger: HTMLElement) => void;
  mailIssue?: string;
  action: ReactNode;
  handoff: ReactNode;
}) {
  const Heading = linked ? "h1" : "h2";
  const { workflow } = booking;
  const ready = workflow.action === "confirm";
  const paymentNext = workflow.action === "pay";
  const date = new Date(booking.date + "T00:00:00Z");
  const validDate = !Number.isNaN(date.getTime());
  const recorded = Boolean(booking.confirmedAt) && !booking.cancelled;
  const contractStatus = booking.contractStatus === "Waiting for performance confirmation"
    ? "Musician signatures received"
    : booking.contractStatus;
  return (
    <div className="performance-overview">
      <header className="performance-heading show-poster">
        {validDate ? (
          <time dateTime={booking.date}>{dateHeading.format(date)}</time>
        ) : <p className="running-kicker">Date pending</p>}
        <Heading data-booking-heading data-name-size={showNameSize(booking.act)} tabIndex={-1}>{booking.act}</Heading>
        <ShowTiming show={booking.performance} />
        <ShowFacts booking={booking} />
      </header>
      <div className="performance-work">
        {recorded && booking.attendanceNote && (
          <section aria-label="Attendance note">
            <p className="running-kicker">Attendance note</p>
            <p className="performance-attribution">{booking.attendanceNote}</p>
          </section>
        )}
        {ready && (
          <a className="button secondary" href={confirmHref}>
            Confirm in Calendar
          </a>
        )}
        {ready && mailIssue && (
          <div className="performance-delivery">
            <p>{mailIssue}</p>
            <button type="button" className="performance-text-action" onClick={(event) => onMailIssue(event.currentTarget)}>
              Review signing or email issue
            </button>
          </div>
        )}
        {!booking.cancelled && (
          <section className="running-contracts" aria-label="Contracts">
            <p className="running-kicker">Contracts</p>
            <p className="performance-contract-status">{contractStatus}</p>
            {!ready && workflow.reason && <p className="performance-attribution">{workflow.reason}</p>}
            {!ready && !paymentNext && action}
          </section>
        )}
        {paymentNext && action && (
          <section className="running-next" aria-label="Next step">
            <p className="running-kicker">Next step</p>
            {action}
          </section>
        )}
        {handoff}
      </div>
    </div>
  );
}
