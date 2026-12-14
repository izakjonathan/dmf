"use client";

import { showTimes } from "@/lib/calendar-view";
import { useState, type ReactNode } from "react";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { isIsoDate } from "@/lib/civil-date";
import { money } from "@/lib/model";
import { bookingActionLabels, bookingDestination } from "@/lib/workflow-copy";
import type { WorkspaceView } from "@/lib/workspace-view";
import { useWorkspaceHref } from "./WorkspaceSurface";

type Booking = WorkspaceView["bookings"][number];

const filters = [
  ["all", "All bookings"], ["blockers", "Needs attention"], ["venue", "To review"],
  ["waiting", "Waiting"], ["history", "Closed"],
] as const;
type Filter = (typeof filters)[number][0];

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const showDate = (date: string) => isIsoDate(date) ? dateFormat.format(new Date(date + "T12:00:00Z")) : "Date pending";

export default function DesktopBookings({ bookings, query, clearQuery, renderActions, initialSelection }: {
  bookings: Booking[];
  query: string;
  clearQuery: () => void;
  renderActions: (booking: Booking) => ReactNode;
  initialSelection: string;
}) {
  const href = useWorkspaceHref();
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState(initialSelection);
  const items = bookingQueueItems(bookings);
  const byId = new Map(items.map(item => [item.booking.id, item]));
  const history = bookings.filter(booking => !byId.has(booking.id))
    .sort((a, b) => b.date.localeCompare(a.date) || a.act.localeCompare(b.act));
  const search = query.trim().toLocaleLowerCase();
  const matches = [...items.map(item => item.booking), ...history].filter(booking =>
    !search || booking.act.toLocaleLowerCase().includes(search));
  const groupOf = (booking: Booking) => byId.get(booking.id)?.group ?? "history";
  const visible = filter === "all" ? matches : matches.filter(booking => groupOf(booking) === filter);
  const selection = visible.find(booking => booking.id === selectedId) ?? visible[0];

  return <>
    <div className="desk-ledger-toolbar">
      <div className="desk-ledger-filters" role="group" aria-label="Booking status">
        {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id}
          onClick={() => setFilter(id)}>{label} <span>{id === "all" ? matches.length : matches.filter(booking => groupOf(booking) === id).length}</span></button>)}
      </div>
      {search && <button className="action-quiet desk-clear-search" type="button" onClick={clearQuery}>Clear search</button>}
    </div>
    {search && <p className="desk-ledger-result" role="status">Results for “{query}”</p>}
    <div className="desk-ledger-grid">
      <div className="desk-ledger-table-wrap" role="region" aria-label="Booking list" tabIndex={0}>
        <table className="desk-ledger-table desk-bookings-table">
          <thead><tr><th scope="col">Artist / band</th><th scope="col">Performance</th><th scope="col">Status</th><th scope="col">Next step</th></tr></thead>
          <tbody>{visible.map(booking => {
            const item = byId.get(booking.id);
            const action = booking.workflow.action as keyof typeof bookingActionLabels;
            const labelled = Object.hasOwn(bookingActionLabels, action) && !booking.cancelled;
            return <tr key={booking.id} data-selected={selection?.id === booking.id || undefined} onClick={() => setSelectedId(booking.id)}>
              <th scope="row"><button className="desk-ledger-select" type="button" aria-pressed={selection?.id === booking.id}
                aria-controls="desktop-booking-detail" onClick={() => setSelectedId(booking.id)}>{booking.act}</button>
                <a className="desk-row-open" href={href(bookingDestination(booking.id))}>{booking.act}</a></th>
              <td><span className="desk-ledger-date">{showDate(booking.date)}</span>{showTimes(booking)?.start && <small>{showTimes(booking)?.start}</small>}</td>
              <td><span className="desk-ledger-status" data-tone={item?.group}>{booking.workflow.label}{"payment" in booking.workflow && booking.workflow.payment === "Awaiting payment" ? " · awaiting payment" : ""}</span></td>
              <td className="desk-ledger-step row-action">{labelled
                ? <a className="row-action-link" data-kind={action === "details" ? "alert" : undefined}
                    href={href(bookingDestination(booking.id, action))} onClick={(event) => event.stopPropagation()}>{bookingActionLabels[action]}</a>
                : item?.title || "—"}</td>
            </tr>;
          })}</tbody>
        </table>
        {!visible.length && <p className="desk-ledger-empty" role="status">{search ? "No bookings match this search and status." : "No bookings in this view."}</p>}
      </div>
      {selection && <aside id="desktop-booking-detail" className="desk-ledger-detail" aria-label="Selected booking">
        <header><span className="desk-ledger-status" data-tone={byId.get(selection.id)?.group}>{selection.workflow.label}{"payment" in selection.workflow && selection.workflow.payment === "Awaiting payment" ? " · awaiting payment" : ""}</span>
          <h2>{selection.act}</h2>
          <p>{showDate(selection.date)}{showTimes(selection)?.start && " · " + showTimes(selection)?.start}</p>
        </header>
        <dl className="desk-ledger-facts">
          <div><dt>Lineup</dt><dd>{selection.members.length} / {selection.expectedMembers} registered</dd></div>
          <div><dt>Fee per musician</dt><dd>{money(selection.fee)}</dd></div>
          <div><dt>Attendance</dt><dd>{selection.confirmedAt ? "Recorded" : "Pending"}</dd></div>
          <div><dt>Contracts signed</dt><dd>{selection.members.filter(member => member.signed).length} / {selection.expectedMembers}</dd></div>
        </dl>
        {renderActions(selection)}
        <a className="desk-ledger-link" href={href(bookingDestination(selection.id))}>Open full booking <span aria-hidden="true">→</span></a>
      </aside>}
    </div>
  </>;
}
