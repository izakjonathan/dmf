import type { ReactNode } from "react";
import { money } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import {
  contractProgress,
  excludedFromPayment,
  paymentSplit,
} from "@/lib/contract-payment-view";
import "./contract-payment-progress.css";

type View = WorkspaceView["bookings"][number];

const showDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function BookingContractProgress({
  booking,
  children,
}: {
  booking: View;
  children?: ReactNode;
}) {
  const { subtitle, attention } = contractProgress(booking);
  const stamp = new Date(booking.date + "T00:00:00Z");
  return (
    <li className="contract-card workflow-contract-card">
      <div>
        <div className="workflow-contract-heading">
          <h3>{booking.act}</h3>
          {!Number.isNaN(stamp.getTime()) && (
            <time dateTime={booking.date}>{showDate.format(stamp)}</time>
          )}
        </div>
        <p
          data-attention={attention || undefined}
          className="workflow-card-blocker"
        >
          {subtitle}
        </p>
        <p className="workflow-contract-status">{booking.contractStatus}</p>
      </div>
      {(booking.members.length > 0 || booking.expectedMembers > 0) && (
        <details className="quiet-disclosure workflow-contract-members">
          <summary>
            Musician status · {booking.members.length}/{booking.expectedMembers}{" "}
            registered
          </summary>
          {booking.members.length > 0 && (
            <ul>
              {booking.members.map((member) => (
                <li key={member.id}>
                  <strong>{member.name}</strong>
                  <span>
                    {member.exceptionResolution
                      ? "Exception resolved"
                      : booking.confirmedAt && member.attendance === "absent"
                        ? member.signed
                          ? "Signed · artist absent"
                          : "Absent · signing not needed"
                        : member.signatureStatus}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {booking.members.length < booking.expectedMembers && (
            <p>
              {booking.expectedMembers - booking.members.length} registrations
              still needed.
            </p>
          )}
        </details>
      )}
      {children && <div className="contract-card-actions">{children}</div>}
    </li>
  );
}

export function BookingPaymentSplit({ booking }: { booking: View }) {
  const { agreed, recorded, ready, notReady, note } = paymentSplit(booking);
  const pieces = [
    ...(agreed === null ? [] : [["Agreed lineup total", agreed] as const]),
    ["Recorded as paid", recorded] as const,
    ["Ready to pay", ready] as const,
    ...(notReady === null ? [] : [["Not yet ready", notReady] as const]),
  ];
  return (
    <div className="workflow-payment-split" aria-label="Booking fee breakdown">
      <dl>
        {pieces.map(([label, amount]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{money(amount)}</dd>
          </div>
        ))}
      </dl>
      {note && <p>{note}</p>}
    </div>
  );
}

export function displayWorkflowPaymentAmount(member: View["members"][number]) {
  if (excludedFromPayment(member)) return "Not included";
  return member.amount ? money(member.amount) : "Fee to confirm";
}
