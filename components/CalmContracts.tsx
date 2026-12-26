"use client";

import type { ReactNode } from "react";
import { contractProgress, signatureCount } from "@/lib/contract-payment-view";
import { today } from "@/lib/model";
import { calmStatus, StatusMark } from "./CalmBookings";
import type { View } from "./BookingParts";
import { bandPicture } from "@/lib/band-gradient";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";

const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const noon = (value: string) => new Date(value + "T12:00:00Z");
const monthShort = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export type ContractRow = { booking: View; canIssue: boolean; canSign: boolean; signed: number };
const sorts = [["date", "Date"], ["act", "Act"], ["signed", "Signed"]] as const;

function memberStatus(booking: View, member: View["members"][number]) {
  if (member.exceptionResolution) return "Exception resolved";
  if (booking.confirmedAt && member.attendance === "absent") return member.signed ? "Signed, artist absent" : "Absent, signing not needed";
  // The contract itself says what the venue has to do first. For the musician it only means this.
  if (["Awaiting venue signature", "Ready to send"].includes(member.signatureStatus)) return "Not sent yet";
  return member.signatureStatus;
}

/** Contracts to review: the list, and the chosen contract with its next step and who has signed. */
export function CalmContracts({ rows, selectedId, sort, descending, onSort, onSelect, issueAll, renderActions, renderSend }: {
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
}) {
  const day = today();
  const status = calmStatus(rows.map((row) => row.booking));
  // While the band contact has not answered, the booking says the same here as on every other page.
  const said = (booking: View) => {
    const shared = status.get(booking.id)!;
    return !booking.performance && shared.kind === "wait" ? shared.text : contractProgress(booking).subtitle;
  };
  const selected = rows.find((row) => row.booking.id === selectedId) ?? rows[0];
  const send = selected && renderSend(selected.booking);
  // Whoever can be ticked in the list is not repeated here.
  const people = (selected?.booking.members ?? []).filter((member) => !send || member.signatureStatus !== "Ready to send");
  const joined = selected?.booking.members.length ?? 0;
  const expected = Math.max(joined, selected?.booking.expectedMembers ?? 0);

  if (!selected) return <p className="run-none desk-card">No booking contracts to review.</p>;
  const chosen = contractProgress(selected.booking);
  return (
    <div className="contract-split">
      <section className="contract-list desk-card" aria-labelledby="contract-list-title">
        <header>
          <h2 id="contract-list-title">To review <span>{rows.length}</span></h2>
          <div className="contract-sort" role="group" aria-label="Sort contracts">
            {sorts.map(([key, label]) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => onSort(key)}>
              {label}{sort === key && <><span aria-hidden="true">{descending ? " ↓" : " ↑"}</span><span className="sr-only">{descending ? ", descending" : ", ascending"}</span></>}</button>)}
          </div>
        </header>
        {issueAll}
        <ul onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".board-row")];
          const next = buttons[buttons.indexOf(event.target as HTMLButtonElement) + (event.key === "ArrowDown" ? 1 : -1)];
          if (!next) return;
          event.preventDefault(); next.focus(); next.click();
        }}>
          {rows.map(({ booking, canIssue, canSign, signed }) => {
            const { attention } = contractProgress(booking);
            const { needed } = signatureCount(booking);
            const kind = attention ? "problem" : canSign || canIssue ? "you" : status.get(booking.id)!.kind;
            return <li key={booking.id}><button type="button" className="board-row" aria-pressed={booking.id === selected.booking.id}
              aria-controls="contract-chosen" onClick={(event) => {
                onSelect(booking.id);
                // On narrow screens the chosen contract sits below the list, so a tap brings it into view.
                const chosen = document.getElementById("contract-chosen");
                if (event.detail && chosen && chosen.getBoundingClientRect().top >= event.currentTarget.getBoundingClientRect().bottom)
                  chosen.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
              }}>
              <span className="row-date" data-today={booking.date === day || undefined}>
                <b>{isDay(booking.date) ? Number(booking.date.slice(8)) : "?"}</b>
                <small>{booking.date === day ? "Tonight" : isDay(booking.date) ? monthShort.format(noon(booking.date)) : "No date"}</small>
              </span>
              <span className="row-what"><strong>{booking.act}</strong></span>
              <span className="desk-pill" data-kind={kind}><StatusMark kind={kind} />{canIssue ? "Ready to issue" : said(booking)}</span>
              <span className="row-signed"><b>{needed ? `${signed}/${needed}` : "0"}</b><small>signed</small></span>
            </button></li>;
          })}
        </ul>
      </section>

      <div id="contract-chosen" className="contract-chosen">
        <article className="today-stage" aria-labelledby="contract-chosen-title">
          <BandPicture booking={selected.booking} />
          <StageGlass picture={bandPicture(selected.booking)} className="stage-when">{isDay(selected.booking.date) ? longDay.format(noon(selected.booking.date)) : "Date to be agreed"}</StageGlass>
          <StageGlass picture={bandPicture(selected.booking)} className="stage-panel">
            <div aria-live="polite">
              <h2 id="contract-chosen-title">{selected.booking.act}</h2>
              {/* When the venue has to act, the button beside this says so. */}
              {(chosen.attention || (!selected.canSign && !selected.canIssue)) && <p>{said(selected.booking)}</p>}
            </div>
            <div className="stage-actions">{renderActions(selected)}</div>
          </StageGlass>
        </article>
        <section className="contract-people desk-card" aria-labelledby="contract-people-title">
          <header><h2 id="contract-people-title">{send ? "Contracts to send" : "Signatures"}</h2></header>
          {send}
          {people.length > 0 && <ul>{people.map((member) => <li key={member.id}>
            <strong>{member.name}</strong><span className="desk-pill" data-kind={member.signed ? "done" : undefined}>
              <StatusMark kind={member.signed ? "done" : "wait"} />{memberStatus(selected.booking, member)}</span>
          </li>)}</ul>}
          {joined < expected && <p className="today-none">{expected - joined} {expected - joined === 1 ? "musician has" : "musicians have"} not registered yet.</p>}
        </section>
      </div>
    </div>
  );
}
