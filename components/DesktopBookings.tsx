"use client";

import { showTimes } from "@/lib/calendar-view";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { isIsoDate } from "@/lib/civil-date";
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
const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const monthLabel = (date: string) => isIsoDate(date) ? monthFormat.format(new Date(date + "T12:00:00Z")) : "Date pending";

/** Open bookings by month, soonest first; closed ones last, newest first. */
function grouped(bookings: Booking[], isClosed: (booking: Booking) => boolean) {
  const open = bookings.filter(booking => !isClosed(booking)).sort((a, b) =>
    a.date.localeCompare(b.date) || (showTimes(a)?.start || "99:99").localeCompare(showTimes(b)?.start || "99:99") || a.act.localeCompare(b.act));
  const closed = bookings.filter(isClosed).sort((a, b) => b.date.localeCompare(a.date) || a.act.localeCompare(b.act));
  const groups: { label: string; rows: Booking[] }[] = [];
  for (const booking of open) {
    const label = monthLabel(booking.date);
    if (groups.at(-1)?.label !== label) groups.push({ label, rows: [] });
    groups.at(-1)!.rows.push(booking);
  }
  if (closed.length) groups.push({ label: "Closed", rows: closed });
  return groups;
}

export default function DesktopBookings({ bookings, query, clearQuery, renderBooking, selectedId, onSelect }: {
  bookings: Booking[];
  query: string;
  clearQuery: () => void;
  renderBooking: (booking: Booking) => ReactNode;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const href = useWorkspaceHref();
  const [filter, setFilter] = useState<Filter>("all");
  const card = useRef<HTMLElement>(null);
  const items = bookingQueueItems(bookings);
  const byId = new Map(items.map(item => [item.booking.id, item]));
  const history = bookings.filter(booking => !byId.has(booking.id))
    .sort((a, b) => b.date.localeCompare(a.date) || a.act.localeCompare(b.act));
  const search = query.trim().toLocaleLowerCase();
  const matches = [...items.map(item => item.booking), ...history].filter(booking =>
    !search || booking.act.toLocaleLowerCase().includes(search));
  const groupOf = (booking: Booking) => byId.get(booking.id)?.group ?? "history";
  const visible = filter === "all" ? matches : matches.filter(booking => groupOf(booking) === filter);
  const selection = bookings.find(booking => booking.id === selectedId) ?? visible[0];
  function select(id: string) {
    onSelect(id);
    if (id === selectedId && matchMedia("(max-width: 820px)").matches) {
      card.current?.scrollIntoView({ block: "start" });
      card.current?.querySelector<HTMLElement>("[data-booking-heading]")?.focus({ preventScroll: true });
    }
  }
  useEffect(() => {
    if (!selectedId || selection?.id !== selectedId) return;
    if (location.hash === "#booking-details" || matchMedia("(max-width: 820px)").matches) {
      card.current?.scrollIntoView({ block: "start" });
      card.current?.querySelector<HTMLElement>("[data-booking-heading]")?.focus({ preventScroll: true });
    }
  }, [selectedId, selection?.id]);

  return <>
    <div className="desk-ledger-toolbar">
      <div className="desk-ledger-filters" role="group" aria-label="Booking status">
        {filters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id}
          onClick={() => setFilter(id)}>{label} <span>{id === "all" ? matches.length : matches.filter(booking => groupOf(booking) === id).length}</span></button>)}
      </div>
      {search && <button className="action-quiet desk-clear-search" type="button" onClick={clearQuery}>Clear search</button>}
    </div>
    {search && <p className="desk-ledger-result" role="status">Results for “{query}”</p>}
    <div className="desk-ledger-grid desk-bookings-grid">
      <div className="desk-ledger-table-wrap" role="region" aria-label="Booking list" tabIndex={0}>
        <table className="desk-ledger-table desk-bookings-table">
          <thead><tr><th scope="col">Artist / band</th><th scope="col">Date / time</th><th scope="col">Status</th><th scope="col">Next step</th></tr></thead>
          {grouped(visible, booking => groupOf(booking) === "history").map(group => <tbody key={group.label}>
            <tr className="desk-group-row"><th scope="colgroup" colSpan={4}>{group.label}<span>{group.rows.length}</span></th></tr>
            {group.rows.map(booking => {
            const item = byId.get(booking.id);
            const action = booking.workflow.action as keyof typeof bookingActionLabels;
            const labelled = Object.hasOwn(bookingActionLabels, action) && !booking.cancelled;
            return <tr key={booking.id} data-selected={selection?.id === booking.id || undefined} onClick={() => select(booking.id)}>
              <th scope="row"><button className="desk-ledger-select" type="button" aria-pressed={selection?.id === booking.id}
                aria-controls="desktop-booking-detail" onClick={(event) => {
                  event.stopPropagation();
                  select(booking.id);
                }}>{booking.act}</button></th>
              <td className="desk-ledger-when">
                <span className="desk-ledger-date">{showDate(booking.date)}</span>
                {isIsoDate(booking.date) && <span className="desk-ledger-day" aria-hidden="true">
                  <b>{Number(booking.date.slice(8))}</b><small>{weekdayFormat.format(new Date(booking.date + "T12:00:00Z"))}</small></span>}
                {showTimes(booking)?.start && <small className="desk-ledger-time">{showTimes(booking)?.start}</small>}
              </td>
              <td><span className="desk-ledger-status" data-tone={item?.group}>{booking.workflow.label}{"payment" in booking.workflow && booking.workflow.payment === "Awaiting payment" ? " · awaiting payment" : ""}</span></td>
              <td className="desk-ledger-step row-action">{labelled
                ? <a className="row-action-link" data-kind={action === "details" ? "alert" : undefined}
                    href={href(bookingDestination(booking.id, action))} onClick={(event) => {
                      event.stopPropagation();
                      if (action === "details" && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                        event.preventDefault();
                        select(booking.id);
                        requestAnimationFrame(() => card.current?.scrollIntoView({ block: "nearest" }));
                      }
                    }}>{bookingActionLabels[action]}</a>
                : item?.title || "—"}</td>
            </tr>;
          })}</tbody>)}
        </table>
        {!visible.length && <p className="desk-ledger-empty" role="status">{search ? "No bookings match this search and status." : "No bookings in this view."}</p>}
      </div>
      {selection && <aside ref={card} id="desktop-booking-detail" className="desk-ledger-detail control-booking-card" aria-label="Selected booking">
        {renderBooking(selection)}
      </aside>}
    </div>
  </>;
}
