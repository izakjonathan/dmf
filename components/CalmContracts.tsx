"use client";

import { useState, type ReactNode } from "react";
import { countWord } from "@/lib/headline";
import { contractProgress, readyToReviewContract, signatureCount } from "@/lib/contract-payment-view";
import { money, today } from "@/lib/model";
import { calmStatus, type CalmStatus } from "./CalmBookings";
import { ShowRow } from "./ShowRow";
import type { View } from "./BookingParts";
import { bookingSteps } from "@/lib/booking-steps";
import { showTimes } from "@/lib/calendar-view";
import { bookingDestination, venueNextStep } from "@/lib/workflow-copy";
import { FactRow, PersonRow, ShowHead, StepBar } from "./ShowCard";
import { useBeside } from "./useWide";

export const signatureProblems = new Set(["Expired", "Revoked", "Email failed", "Email blocked", "Send unconfirmed"]);
/** "6.300 kr. to 2 musicians" */
const contractSum = (booking: View) => {
  const { total } = bookingSteps(booking), count = booking.members.length;
  return total > 0 && `${money(total)} to ${count === 1 ? "one musician" : `${count} musicians`}`;
};

export type ContractRow = { booking: View; canIssue: boolean; canSign: boolean; signed: number; kind: CalmStatus };

/** Every contract that is not finished, and whether the venue or someone else comes next. */
export function contractRows(bookings: readonly View[]): ContractRow[] {
  const status = calmStatus(bookings);
  return bookings.filter(readyToReviewContract).map((booking) => {
    const canIssue = Boolean(!booking.sourceError && booking.artistFirst && !booking.companyFirst &&
      booking.performance && booking.members.length === booking.expectedMembers && booking.fee > 0 &&
      booking.contractsVersion !== booking.version);
    const canSign = !booking.sourceError && booking.workflow.action === "sign";
    const kind = contractProgress(booking).attention ? "problem" : canSign || canIssue ? "you" : status.get(booking.id)!.kind;
    return { booking, canIssue, canSign, signed: signatureCount(booking).signed, kind };
  });
}
const needsVenue = (row: ContractRow) => row.kind === "you" || row.kind === "problem";

/** The title of the Contracts page: what the venue has to do. */
export function contractsHeading(bookings: readonly View[]): string {
  const rows = contractRows(bookings), yours = rows.filter(needsVenue);
  const one = yours.length === 1;
  if (yours.length && yours.every((row) => row.canSign)) return `${countWord(yours.length)} contract${one ? "" : "s"} to sign`;
  if (yours.length) return `${countWord(yours.length)} contract${one ? " needs" : "s need"} you`;
  return "No contracts need you";
}
const sorts = [["date", "Date"], ["act", "Act"], ["signed", "Signed"]] as const;

/** Where one musician's contract is, in the same words on the booking and on Contracts. */
export function memberContract(booking: View, member: View["members"][number]) {
  if (member.exceptionResolution) return "Exception resolved";
  if (booking.confirmedAt && member.attendance === "absent") return member.signed ? "Signed, artist absent" : "Absent, signing not needed";
  // The contract itself says what the venue has to do first. For the musician it only means this.
  if (["Awaiting venue signature", "Ready to send"].includes(member.signatureStatus)) return "Not sent yet";
  return member.signatureStatus;
}

/** Contracts to review: the list, and the chosen contract with its next step and who has signed. */
export function CalmContracts({ rows, selectedId, sort, descending, onSort, onSelect, issueAll, renderActions, renderSend, renderMore, canView, onView, dialog }: {
  rows: readonly ContractRow[];
  selectedId: string;
  sort: string;
  descending: boolean;
  onSort: (key: string) => void;
  onSelect: (id: string) => void;
  /** The button that issues every waiting request at once, when there is more than one. */
  issueAll?: ReactNode;
  renderActions: (row: ContractRow) => ReactNode;
  /** The list of who gets a contract, while some still have to be sent. */
  renderSend: (booking: View) => ReactNode;
  /** More lines at the end of the chosen contract. */
  renderMore: (booking: View) => ReactNode;
  canView: (contractId: string) => boolean;
  onView?: (contractId: string) => void;
  /** The window a contract opens in when there is no room beside the list. */
  dialog: (act: string, content: ReactNode, close: () => void) => ReactNode;
}) {
  const day = today();
  const status = calmStatus(rows.map((row) => row.booking));
  // The booking says the same here as on every other page, unless something is wrong with the contract itself.
  const said = (booking: View) => {
    const { attention, subtitle } = contractProgress(booking);
    return attention ? subtitle : status.get(booking.id)!.text;
  };
  const beside = useBeside();
  const [opened, setOpened] = useState("");
  const yours = rows.filter(needsVenue), others = rows.filter((row) => !needsVenue(row));
  const selected = rows.find((row) => row.booking.id === selectedId) ?? yours[0] ?? rows[0];
  const send = selected && renderSend(selected.booking);
  // Whoever can be ticked in the list is not repeated here.
  const people = (selected?.booking.members ?? []).filter((member) => !send || member.signatureStatus !== "Ready to send");
  const joined = selected?.booking.members.length ?? 0;
  const expected = Math.max(joined, selected?.booking.expectedMembers ?? 0);

  if (!selected) return <p className="run-none desk-card">No booking contracts to review.</p>;
  const chosen = contractProgress(selected.booking), actions = renderActions(selected);
  const about = selected.canSign ? contractSum(selected.booking)
    : selected.canIssue ? "Stagebook emails each musician their own contract." : venueNextStep(selected.booking)?.detail;
  const row = ({ booking, canIssue, signed, kind }: ContractRow) => {
    const { needed } = signatureCount(booking);
    return <li key={booking.id}><button type="button" className="board-row show-row"
      {...(beside ? { "aria-pressed": booking.id === selected.booking.id, "aria-controls": "contract-chosen" } : { "aria-haspopup": "dialog" as const })}
      onClick={() => { onSelect(booking.id); if (!beside) setOpened(booking.id); }}>
      <ShowRow booking={booking} status={{ kind, text: canIssue ? "Ready to issue" : said(booking) }} today={day}
        end={<span className="row-signed"><b>{needed ? `${signed}/${needed}` : "0"}</b><small>signed</small></span>} />
    </button></li>;
  };
  const detail = () => <div id="contract-chosen" className="contract-chosen">
    <ShowHead id="contract-chosen-title" booking={selected.booking} times={showTimes(selected.booking)} />
    <section className="dash-next" data-tone={selected.kind === "problem" || selected.kind === "you" ? selected.kind : "wait"} aria-labelledby="contract-next-title">
      <StepBar states={bookingSteps(selected.booking).states} problem={selected.kind === "problem"} />
      <div aria-live="polite">
        <h3 id="contract-next-title">{chosen.attention ? said(selected.booking) : selected.canSign ? "Needs your signature" : selected.canIssue ? "Ready to issue" : said(selected.booking)}</h3>
        {about && <p>{about}</p>}
      </div>
      {actions && <div className="stage-actions">{actions}</div>}
    </section>
    <section className="dash-people contract-signs desk-card" aria-labelledby="contract-people-title">
      <header><h3 id="contract-people-title">{send ? "Contracts to send" : "Signatures"}</h3></header>
      {send}
      {people.length > 0 && <ul>{people.map((member) => {
        const view = onView && member.signed && member.contractId && canView(member.contractId) ? member.contractId : "";
        return <PersonRow key={member.id} name={member.name}
          status={{ kind: member.signed ? "done" : signatureProblems.has(member.signatureStatus) ? "problem" : "wait", text: memberContract(selected.booking, member) }}
          onPress={view && onView ? () => onView(view) : undefined} says="View contract" />;
      })}</ul>}
      {joined < expected && <p className="today-none">{expected - joined} {expected - joined === 1 ? "musician has" : "musicians have"} not registered yet.</p>}
    </section>
    <ul className="dash-more desk-card" aria-label="More about this contract">
      <FactRow label="Booking" value={selected.booking.act} says="Open booking" href={bookingDestination(selected.booking.id)} />
      {renderMore(selected.booking)}
    </ul>
  </div>;
  return (
    <div className="contract-split">
      <section className="contract-list desk-card" aria-labelledby="contract-list-title">
        <header>
          <h2 id="contract-list-title">{yours.length ? "Needs you" : "Waiting"} <span>{yours.length || others.length}</span></h2>
          <div className="contract-sort" role="group" aria-label="Sort contracts">
            {sorts.map(([key, label]) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => onSort(key)}>
              {label}{sort === key && <><span aria-hidden="true">{descending ? " ↓" : " ↑"}</span><span className="sr-only">{descending ? ", descending" : ", ascending"}</span></>}</button>)}
          </div>
        </header>
        {issueAll}
        <div className="contract-groups" onKeyDown={(event) => {
          if (!beside || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".board-row")];
          const next = buttons[buttons.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1)];
          if (!next) return;
          event.preventDefault(); next.focus(); next.click();
        }}>
          {yours.length > 0 && <ul aria-labelledby="contract-list-title">{yours.map(row)}</ul>}
          {others.length > 0 && <>
            {yours.length > 0 && <h2 id="contract-waiting-title">Waiting <span>{others.length}</span></h2>}
            <ul aria-labelledby={yours.length ? "contract-waiting-title" : "contract-list-title"}>{others.map(row)}</ul>
          </>}
        </div>
      </section>

      {beside ? detail() : opened === selected.booking.id && dialog(selected.booking.act, detail(), () => setOpened(""))}
    </div>
  );
}
