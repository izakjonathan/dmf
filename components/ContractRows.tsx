"use client";

import { useState, type ReactNode } from "react";
import type { CalmStatus } from "./CalmBookings";
import { RowDate, RowPicture, RowStatus } from "./ShowRow";
import { SearchField } from "./WorkspaceChrome";

type Booking = { id: string; act: string } & Parameters<typeof RowPicture>[0]["booking"];

/** One contract, signing request or link as a row: the same parts as every other list. With `href` the row itself opens it. */
export function ContractRow({ title, date, detail, status, kind, booking, href, children }: {
  title: string;
  date?: string;
  detail?: string;
  status: string;
  kind: CalmStatus;
  booking?: Booking;
  href?: string;
  children?: ReactNode;
}) {
  const inside = <>
    <RowDate date={date ?? ""} />
    {booking && <RowPicture booking={booking} />}
    <span className="row-what"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
    <RowStatus kind={kind}>{status}</RowStatus>
  </>;
  return href ? <li><a className="board-row show-row" href={href}>{inside}</a></li>
    : <li className="show-row">{inside}{children && <div className="contract-row-actions">{children}</div>}</li>;
}

type Contract = { id: string; performer: string; date: string; finalized: boolean };

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const firstShown = 20;

/** Every signed contract, the latest show first, a month at a time. Pressing one opens it. */
export function ContractCopies({ contracts, bookings, busy, onOpen }: {
  contracts: readonly Contract[];
  bookings: readonly (Booking & { members: readonly { contractId?: string }[] })[];
  busy: boolean;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const shows = new Map(bookings.flatMap((booking) => booking.members.flatMap((member) => member.contractId ? [[member.contractId, booking] as const] : [])));
  const needle = query.trim().toLowerCase();
  const matching = contracts.map((contract) => ({ ...contract, booking: shows.get(contract.id) }))
    .filter(({ performer, booking }) => !needle || [performer, booking?.act ?? ""].some((text) => text.toLowerCase().includes(needle)))
    .sort((a, b) => b.date.localeCompare(a.date) || (a.booking?.act ?? "").localeCompare(b.booking?.act ?? ""));
  const shown = all || needle ? matching : matching.slice(0, firstShown);
  const months: { title: string; items: typeof shown }[] = [];
  for (const contract of shown) {
    const title = isDay(contract.date) ? monthName.format(new Date(contract.date + "T12:00:00Z")) : "Date not set";
    if (months.at(-1)?.title === title) months.at(-1)!.items.push(contract);
    else months.push({ title, items: [contract] });
  }
  return <>
    <SearchField label="Search contracts" placeholder="Musician or act" value={query} onChange={setQuery} />
    {months.length ? <div className="contract-rows contract-groups desk-card">
      {months.map(({ title, items }) => <div key={title} className="contract-list-month">
        <h2>{title}</h2>
        <ul>{items.map(({ id, performer, date, finalized, booking }) => <li key={id}>
          <button type="button" className="board-row show-row" aria-haspopup="dialog" disabled={busy} onClick={() => onOpen(id)}>
            <RowDate date={date} />
            <RowPicture booking={booking ?? { id, act: performer }} />
            <span className="row-what"><strong>{booking?.act ?? performer}</strong>{booking && <small>{performer}</small>}</span>
            <RowStatus kind={finalized ? "done" : "wait"}>{finalized ? "Both signed" : "Musician signed"}</RowStatus>
          </button>
        </li>)}</ul>
      </div>)}
      {shown.length < matching.length && <button type="button" className="desk-soft" onClick={() => setAll(true)}>Show all {matching.length}</button>}
    </div> : <p className="run-none desk-card">No contracts match “{query.trim()}”.</p>}
  </>;
}
