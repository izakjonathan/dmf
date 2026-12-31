"use client";
import { type Booking, type BookingMail } from "@/lib/bookings";
import { bookingMailStatus } from "@/lib/workflow-copy";
import { today } from "@/lib/basics";
import type { WorkspaceView } from "@/lib/workspace-view";
import { request as askServer } from "@/lib/request";

export type View = WorkspaceView["bookings"][number];
export type Account = {
  memberId: string;
  name: string;
  email: string;
  registration?: string;
  account?: string;
  iban?: string;
  mobilePayNumber?: string;
  /** The day they were last paid, when that went to another bank account than this one. */
  changedSince?: string;
  payee?: string;
  cvr?: string;
  /** The last email that asked for a missing account, while its link still works. */
  request?: { status: string; at: string; error?: string };
};
/** Bookings have an address of their own. With a body it saves something, without one `query` says what to get. */
export const request = (body?: object, query = "") =>
  askServer("/api/bookings" + (body ? "?desk=1" : query), body, "Please try again.");


export function needsEmailAttention(mail: View["mail"][number]) {
  return ["failed", "uncertain"].includes(mail.status) || (mail.status === "pending" && Boolean(mail.error));
}

export type BookingMember = View["members"][number];

export function signingTask(booking: View, member: BookingMember) {
  if (booking.cancelled || booking.sourceError || member.paymentId ||
    (booking.companyFirst && !(booking.confirmedAt && member.attendance === "played" && !member.exceptionResolution)) ||
    !member.signingDeadline) return null;
  if (["Expired", "Revoked"].includes(member.signatureStatus)) return "reissue";
  return member.signingDeadline >= today() && member.contractId && !member.signed ? "copy" : null;
}


export function TechnicalSchedule({
  performance,
  busy,
  save,
}: {
  performance: NonNullable<Booking["performance"]>;
  busy: boolean;
  save: (data: Record<string, FormDataEntryValue>) => void;
}) {
  return (
    <details className="quiet-disclosure">
      <summary>Adjust technical notes</summary>
      <form
        className="booking-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <label>
          Notes for technicians (optional)
          <textarea
            name="technicalNotes"
            rows={2}
            maxLength={1000}
            defaultValue={performance.technicalNotes}
          />
        </label>
        <button disabled={busy}>Save technical notes</button>
      </form>
    </details>
  );
}

export function BookingEmailCopy({
  mail,
}: {
  mail: Pick<BookingMail, "kind" | "status" | "error" | "to">;
}) {
  const { title, label, detail } = bookingMailStatus(mail);
  return (
    <span className="booking-email-copy">
      <strong>
        {title} · {label}
      </strong>
      <small>{mail.to}</small>
      {detail && <small>{detail}</small>}
    </span>
  );
}
