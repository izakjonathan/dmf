"use client";
import { RevealSensitive } from "./RevealSensitive";
import { useEffect, useRef, useState } from "react";
import { type Booking, type BookingMail } from "@/lib/bookings";
import { bookingMailStatus } from "@/lib/workflow-copy";
import { today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";

export function bookingDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}
export type View = WorkspaceView["bookings"][number];
export type Account = {
  memberId: string;
  name: string;
  email: string;
  registration?: string;
  account?: string;
  iban?: string;
  mobilePayNumber?: string;
  payee?: string;
  cvr?: string;
};
export async function request(body?: object, query = "") {
  const response = await fetch(
    "/api/bookings" + (body ? "?desk=1" : query),
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Please try again.");
  return result;
}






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



export function VenueNotes({
  notes,
  busy,
  save,
}: {
  notes?: string;
  busy: boolean;
  save: (venueNotes: string) => void;
}) {
  return (
    <details className="quiet-disclosure">
      <summary>{notes ? "Edit notes for the band" : "Add notes for the band"}</summary>
      <form
        className="booking-form"
        onSubmit={(event) => {
          event.preventDefault();
          save(String(new FormData(event.currentTarget).get("venueNotes") ?? ""));
        }}
      >
        <label>
          Notes for the band (shown on their night sheet)
          <textarea name="venueNotes" rows={3} maxLength={1000} defaultValue={notes} />
        </label>
        <button disabled={busy}>Save notes</button>
      </form>
    </details>
  );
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

export function Schedule({ booking }: { booking: Booking }) {
  const p = booking.performance;
  return p ? (
    <div className="booking-schedule">
      <strong>
        {p.start}–{p.end}
        {p.end < p.start && " (next day)"}
      </strong>
      <span>
        {p.sets} × {p.minutesPerSet} minutes
      </span>
      {p.genre && <span>Genre · {p.genre}</span>}
      {p.technicalNotes && <p>Notes · {p.technicalNotes}</p>}
      {p.requests && <p>Requests · {p.requests}</p>}
    </div>
  ) : (
    <p className="fine">
      Waiting for the band contact to complete the schedule.
    </p>
  );
}

export function BookingChecklist({ booking }: { booking: View }) {
  const registered = booking.members.length;
  const signed = booking.members.filter((m) => m.signed).length;
  const paid = booking.members.filter((m) => m.status === "Paid").length;
  const recorded = booking.members.filter((m) => m.attendance).length;
  const company = booking.approvedVersion === booking.version;
  return (
    <div className="booking-progress">
      <p>
        <strong>{booking.contractStatus}</strong>
      </p>
      <ul className="booking-checklist">
        <li>
          <span>Schedule</span>
          <strong>{booking.performance ? "Ready" : "Waiting"}</strong>
        </li>
        <li>
          <span>Musicians registered</span>
          <strong>
            {registered}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Venue signature</span>
          <strong>{company ? "Signed" : "Waiting"}</strong>
        </li>
        <li>
          <span>Musician signatures</span>
          <strong>
            {signed}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Attendance recorded</span>
          <strong>
            {recorded}/{booking.expectedMembers}
          </strong>
        </li>
        <li>
          <span>Payments recorded</span>
          <strong>
            {paid}/{booking.expectedMembers}
          </strong>
        </li>
      </ul>
    </div>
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

export function PaymentInstructions({ booking, members, onMissing }: {
  booking: View;
  members: View["members"];
  /** Told who has no bank details on file, once the details have loaded. */
  onMissing: (names: string[]) => void;
}) {
  return (
    <details className="quiet-disclosure payment-instructions">
      <summary>Payment instructions · {booking.act}</summary>
      <PaymentAccountList booking={booking} members={members} onMissing={onMissing} />
    </details>
  );
}

function PaymentAccountList({ booking, members, onMissing }: Parameters<typeof PaymentInstructions>[0]) {
  const [accounts, setAccounts] = useState<Account[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const report = useRef(onMissing);
  report.current = onMissing;
  const chosen = useRef(members);
  chosen.current = members;
  const memberIds = members.map(({ id }) => id).join(":");
  useEffect(() => {
    const selectedIds = new Set(memberIds.split(":"));
    let current = true;
    request(undefined, "?accounts=" + encodeURIComponent(booking.id)).then((result) => {
      if (!current) return;
      const found: Account[] = result.accounts.filter((account: Account) => selectedIds.has(account.memberId));
      setAccounts(found);
      report.current(chosen.current.filter((member) => {
        const account = found.find((value) => value.memberId === member.id);
        return member.paymentType !== "Cash" && !(account && payoutDetails(member.paymentType, account));
      }).map((member) => member.name));
    }).catch((e: Error) => {
      if (current) setError(e.message);
    });
    return () => { current = false; };
  }, [booking.id, memberIds, attempt]);

  return <div className="payment-instructions-body">
    {error ? <>
      <p className="error" role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button>
    </> : !accounts ? <p role="status">Loading payment instructions…</p> : members.map((member) => {
      const account = accounts.find((value) => value.memberId === member.id);
      return <div className="booking-account" key={member.id}>
        {account ? <PaymentDetails method={member.paymentType} account={account} bookingId={booking.id} />
          : <p>{member.name} · Payment instructions unavailable.</p>}
      </div>;
    })}
  </div>;
}

/** Where the money goes, or nothing when the musician has not given it. */
function payoutDetails(method: View["members"][number]["paymentType"], account: Account) {
  return method === "Bank transfer"
    ? account.iban || [account.registration, account.account].filter(Boolean).join(" ")
    : method === "Mobilepay" ? account.mobilePayNumber : "";
}

export function PaymentDetails({
  method,
  account,
  bookingId,
}: {
  method: View["members"][number]["paymentType"];
  account: Account;
  bookingId: string;
}) {
  const details = payoutDetails(method, account);
  return (
    <>
      <p>
        <strong>{account.name}</strong> · {account.payee}
        {account.cvr && " · CVR " + account.cvr}
      </p>
      {method === "Cash" ? (
        <p>Cash payment</p>
      ) : details ? (
        <div className="row">
          <span>
            {method === "Mobilepay"
              ? "Mobilepay " + details
              : account.iban
                ? "IBAN " + details
                : "Reg. " +
                  account.registration +
                  " · Account " +
                  account.account}
          </span>
          <RevealSensitive
            target={{ bookingId, memberId: account.memberId }}
            keys={
              method === "Mobilepay"
                ? ["mobilePayNumber"]
                : ["iban", "registration", "account"]
            }
          />
        </div>
      ) : (
        <p>Payment details missing. Contact the musician.</p>
      )}
    </>
  );
}
