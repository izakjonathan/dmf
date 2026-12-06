"use client";

import type { FormEvent, ReactNode } from "react";

type RecordSummary = {
  act: string;
  date: string;
  contractStatus: string;
  confirmedAt?: string;
  confirmedBy?: string;
  attendanceNote?: string;
  cancelled?: boolean;
  expectedMembers: number;
  members: readonly unknown[];
  performance?: {
    start: string;
    end: string;
    sets: number;
    minutesPerSet: number;
  };
  workflow: { label: string; action: string; reason?: string; attendanceMailIssue?: string };
};

const dateHeading = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("en-GB", {
  month: "short", year: "numeric", timeZone: "UTC",
});

export function PerformanceOverview({
  booking,
  linked,
  busy,
  employee,
  onConfirm,
  onExceptions,
  onMailIssue,
  mailIssue,
  action,
  handoff,
}: {
  booking: RecordSummary;
  linked: boolean;
  busy: boolean;
  employee: string;
  onConfirm: (name: string) => void;
  onExceptions: (trigger: HTMLElement) => void;
  onMailIssue: (trigger: HTMLElement) => void;
  mailIssue?: string;
  action: ReactNode;
  handoff: ReactNode;
}) {
  const Heading = linked ? "h1" : "h2";
  const { performance, workflow } = booking;
  const ready = workflow.action === "confirm";
  const paymentNext = workflow.action === "pay";
  const date = new Date(booking.date + "T00:00:00Z");
  const validDate = !Number.isNaN(date.getTime());
  const recorded = Boolean(booking.confirmedAt) && !booking.cancelled;
  const contractStatus = booking.contractStatus === "Waiting for performance confirmation"
    ? "Musician signatures received"
    : booking.contractStatus;
  const statusLabel = booking.cancelled
    ? "Cancelled"
    : recorded
      ? "Performance recorded"
      : ready
        ? "Awaiting confirmation"
        : "Not recorded";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("by") || "").trim();
    if (!busy) onConfirm(name);
  };
  return (
    <div className="performance-overview">
      <header className="performance-heading">
        {validDate ? (
          <time dateTime={booking.date} aria-label={dateHeading.format(date)}>
            <b aria-hidden="true">{date.getUTCDate()}</b>
            <span aria-hidden="true">{monthYear.format(date)}</span>
          </time>
        ) : <p className="running-kicker">Date pending</p>}
        <Heading data-booking-heading tabIndex={-1}>{booking.act}</Heading>
        <div className="performance-schedule">
          {performance ? (
            <strong>
              {performance.start}<span aria-hidden="true"> → </span><span className="performance-sr"> to </span>{performance.end}
            </strong>
          ) : <strong>Set time pending</strong>}
          <p>
            {performance && <>
              {performance.sets} × {performance.minutesPerSet} min <span aria-hidden="true">·</span>{" "}
            </>}
            {booking.members.length}/{booking.expectedMembers} registered
            {performance && performance.end < performance.start && <> <span aria-hidden="true">·</span> Ends next day</>}
          </p>
        </div>
      </header>
      <div className="performance-work">
        <div className="performance-statuses">
          <p className="running-kicker">Performance</p>
          <div
            className="performance-attendance-status"
            data-attendance-recorded={recorded || undefined}
            tabIndex={recorded ? -1 : undefined}
            role={recorded ? "status" : undefined}
          >
            {recorded && (
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12 4 4L19 6" />
              </svg>
            )}
            <strong>{statusLabel}</strong>
          </div>
          {recorded && booking.confirmedBy && (
            <p className="performance-attribution">Confirmed by {booking.confirmedBy}</p>
          )}
          {recorded && booking.attendanceNote && <p className="performance-attribution">{booking.attendanceNote}</p>}
        </div>
        {ready && (
          <div className="performance-confirm" id="confirm-performance">
            <form onSubmit={submit}>
              <label>
                Your name
                <input name="by" autoComplete="name" minLength={2} maxLength={300} required defaultValue={employee} />
              </label>
              <button type="submit" disabled={busy}>{busy ? "Saving…" : "Confirm performance"}</button>
            </form>
            <button type="button" className="performance-text-action" onClick={(event) => onExceptions(event.currentTarget)}>
              Report a change
            </button>
          </div>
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
