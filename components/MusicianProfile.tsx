"use client";

import { useState } from "react";
import { showTimes } from "@/lib/calendar-view";
import { hasCpr, money, needsCpr, today } from "@/lib/basics";
import type { Musician } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { bookingDestination } from "@/lib/workflow-copy";
import type { CalmStatus } from "./CalmBookings";
import { initials } from "./form-parts";
import type { SensitiveDetails } from "./RevealSensitive";
import { FactRow, PlainStatus } from "./ShowCard";
import { RowDate, RowWhat } from "./ShowRow";

type View = WorkspaceView["bookings"][number];
const short = 4;

function feeStatus(booking: View, member: View["members"][number]): { kind: CalmStatus; text: string } {
  if (booking.cancelled) return { kind: "done", text: "Cancelled" };
  if (member.status === "Paid") return { kind: "done", text: "Paid" };
  if (member.exceptionResolution || member.attendance === "absent") return { kind: "done", text: "Did not play" };
  if (member.status === "Ready to pay") return { kind: "you", text: "To pay" };
  return { kind: "wait", text: booking.confirmedAt ? "Waiting" : member.signed ? "Signed" : "Not signed" };
}

/** Who a musician is: what they have been paid, how to reach them, what is on file and where they play. Nothing is changed here; that is behind Edit musician. */
export function MusicianProfile({ profile, masked, paid, bookings, onEdit }: {
  profile: Omit<Musician, "cpr" | "account" | "registration">;
  masked?: SensitiveDetails;
  paid: number;
  bookings: readonly View[];
  onEdit: () => void;
}) {
  const [all, setAll] = useState(false);
  const day = today();
  const shows = bookings.flatMap((booking) => booking.members.filter((member) => member.musicianId === profile.id).map((member) => ({ booking, member })))
    .sort((a, b) => b.booking.date.localeCompare(a.booking.date));
  const bank = Boolean(masked && (masked.iban || masked.account || masked.mobilePayNumber));
  const missing = <PlainStatus kind="problem">Missing</PlainStatus>;
  const business = profile.payee === "Business";
  return <div className="person-card">
    <header>
      <span className="person-mark" aria-hidden="true">{initials(profile.name)}</span>
      <div><h2 data-window-title tabIndex={-1}>{profile.name}</h2>
        <p>{profile.band === profile.name ? "Solo" : profile.band || "Independent"}</p></div>
    </header>
    <dl className="person-sums">
      <div><dt>Paid out</dt><dd>{money(paid)}</dd></div>
      <div><dt>Shows</dt><dd>{shows.length}</dd></div>
    </dl>
    <ul className="dash-more" aria-label="Contact">
      <FactRow label="Email" value={profile.email} href={"mailto:" + profile.email} />
      {profile.phone ? <FactRow label="Phone" value={profile.phone} href={"tel:" + profile.phone.replace(/[^+\d]/g, "")} />
        : <FactRow label="Phone" value="Add" onClick={onEdit} />}
      {profile.address ? <FactRow label="Address" value={profile.address} /> : <FactRow label="Address" value="Add" onClick={onEdit} />}
    </ul>
    <ul className="dash-more" aria-label="Payment and tax">
      <FactRow label="Bank details" value={bank ? "On file" : missing} says="Edit musician" onClick={onEdit} />
      {needsCpr(profile) && <FactRow label="CPR number" value={hasCpr(profile) || masked?.cpr ? "On file" : missing} says="Edit musician" onClick={onEdit} />}
      <FactRow label="Paid as" value={business ? `A business${profile.cvr ? `, CVR ${profile.cvr}` : ""}` : `A person, ${profile.residence === "Abroad" ? profile.country || "abroad" : "Denmark"}`} />
    </ul>
    {shows.length > 0 && <section className="dash-people" aria-labelledby="person-shows">
      <header><h3 id="person-shows">Shows</h3>
        {shows.length > short && <button type="button" className="night-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : "Show all"}</button>}</header>
      <ul>{(all ? shows : shows.slice(0, short)).map(({ booking, member }) => {
        const { kind, text } = feeStatus(booking, member);
        return <li key={member.id}><a className="person-show" href={bookingDestination(booking.id)}>
          <RowDate date={booking.date} today={day} />
          <RowWhat name={booking.act} date={booking.date} hours={showTimes(booking)} today={day} />
          <PlainStatus kind={kind}>{text}</PlainStatus>
        </a></li>;
      })}</ul>
    </section>}
    <button type="button" className="desk-soft person-edit" onClick={onEdit}>Edit musician</button>
  </div>;
}
