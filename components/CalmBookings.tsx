"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { nightOrder, showTimes } from "@/lib/calendar-view";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { countWord } from "@/lib/headline";
import { money, today } from "@/lib/basics";
import type { View } from "./BookingParts";
import { bookingSteps, stepNames } from "@/lib/booking-steps";
import { RowDate, RowPicture, RowStatus, RowWhat, StatusMark } from "./ShowRow";
import { holdRow, RowFold } from "./RowFold";
import { SearchField } from "./WorkspaceChrome";
import { openDialog } from "./openDialog";
import { isDay, monthYear, noon } from "@/lib/day-format";
import { readyToPay } from "@/lib/booking-steps";

/** The five statuses of the calm layout. Each has its own colour and shape, so it reads without colour too. */
export type CalmStatus = "you" | "problem" | "wait" | "pencil" | "done";

export function calmStatus(bookings: readonly View[]) {
  const items = new Map(bookingQueueItems(bookings).map((item) => [item.booking.id, item]));
  return new Map(bookings.map((booking) => {
    const item = items.get(booking.id);
    let kind: CalmStatus;
    let text: string;
    if (booking.cancelled) [kind, text] = ["done", "Cancelled"];
    else if (!item) [kind, text] = ["done", "Complete"];
    else if (booking.tentative) [kind, text] = ["pencil", "Not confirmed"];
    else if (item.group === "blockers") [kind, text] = ["problem", item.title];
    // "Review and sign" is the button. What the booking is waiting for has one name on every page.
    else if (booking.workflow.action === "pay") {
      const ready = readyToPay(booking);
      [kind, text] = ["you", ready ? money(ready) + " to pay" : item.title];
    } else if (item.group === "venue") [kind, text] = ["you", booking.workflow.action === "sign" ? booking.workflow.label : item.cta ?? item.title];
    else [kind, text] = ["wait", item.title];
    return [booking.id, { kind, text }];
  }));
}

export const chevron = (side: "left" | "right" | "down") => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={{ left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", down: "M5 9l7 7 7-7" }[side]} /></svg>;

export { StatusMark };


type BoardFilter = "active" | "you" | "wait" | "pencil" | "past" | "all";
const boardFilters: [BoardFilter, string][] = [
  ["active", "Active"], ["you", "Needs you"], ["wait", "Waiting"],
  ["pencil", "Not confirmed"], ["past", "Past"], ["all", "All"],
];

/** Rows drawn at a time. The next ones follow before the end of the list is in sight, so years of bookings open as fast as a few. */
const rowsAtOnce = 60;

/** Every booking as one row with its status, musicians and fee, a card for each month. Its details open under the row. */
export function CalmBookingBoard({ bookings, selectedId, panel, renderAction, onOpen, onClose, onNew }: {
  bookings: readonly View[];
  selectedId: string;
  /** Shows the selected booking under its row. Left out when bookings open in a window. */
  panel?: (booking: View) => ReactNode;
  /** The button that does the next step for a booking. */
  renderAction: (booking: View) => ReactNode;
  onClose: () => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filter, setFilter] = useState<BoardFilter>("active");
  const [query, setQuery] = useState("");
  const day = today();
  const visible = useMemo(() => bookings.filter((booking) => !booking.retentionArchived), [bookings]);
  const status = useMemo(() => calmStatus(visible), [visible]);
  const past = (booking: View) => isDay(booking.date) && booking.date < day;
  const matches = (booking: View, which: BoardFilter) => {
    const kind = status.get(booking.id)!.kind;
    if (which === "all") return true;
    if (which === "past") return past(booking);
    if (booking.cancelled) return false;
    if (which === "active") return !past(booking) || kind !== "done";
    if (which === "you") return kind === "you" || kind === "problem";
    return kind === which;
  };
  const needle = query.trim().toLowerCase();
  const matching = visible.filter((booking) => !needle || [booking.act, booking.contactName ?? ""].some((text) => text.toLowerCase().includes(needle)));
  const found = new Set(matching);
  const counts = Object.fromEntries(boardFilters.map(([id]) => [id, matching.filter((booking) => matches(booking, id)).length])) as Record<BoardFilter, number>;
  // An open booking keeps its row, also when its last step just took it out of the chosen view.
  const shown = visible.filter((booking) => (found.has(booking) && matches(booking, filter)) || (Boolean(panel) && booking.id === selectedId))
    .sort((a, b) => {
      if (!isDay(a.date) || !isDay(b.date)) return isDay(a.date) ? -1 : isDay(b.date) ? 1 : 0;
      return (filter === "past" || filter === "all" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
        || nightOrder(a).localeCompare(nightOrder(b));
    });
  // Another view or search starts from the top again. An open booking is always drawn, however far down it is.
  const list = filter + needle;
  const [drawn, setDrawn] = useState({ list, rows: rowsAtOnce });
  const rows = Math.max(drawn.list === list ? drawn.rows : rowsAtOnce, panel ? shown.findIndex((booking) => booking.id === selectedId) + 1 : 0);
  const more = shown.length > rows;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more || !end.current) return;
    const near = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setDrawn({ list, rows: rows + rowsAtOnce }); }, { rootMargin: "1500px" });
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, list, rows]);
  const months: { title: string; items: View[] }[] = [];
  for (const booking of shown.slice(0, rows)) {
    const title = isDay(booking.date) ? monthYear.format(noon(booking.date)) : "Date to be agreed";
    if (months.at(-1)?.title === title) months.at(-1)!.items.push(booking);
    else months.push({ title, items: [booking] });
  }
  const needing = visible.filter((booking) => matches(booking, "you")).length, active = visible.filter((booking) => matches(booking, "active")).length;
  /** Where the booking is, who plays and what it costs. A finished or cancelled booking stands at no step. */
  const cells = (booking: View) => {
    const { kind, text } = status.get(booking.id)!, joined = booking.members.length;
    const { states, current, signed, needed, total } = bookingSteps(booking);
    return <>
      <span className="ledger-step ledger-status" data-now={current >= 0 || undefined}>
        <RowStatus kind={kind}>{text}</RowStatus>
        <span className="ledger-bar" data-tone={kind === "you" || kind === "problem" ? kind : undefined} aria-hidden="true">
          {states.map((state, index) => <i key={stepNames[index]} data-state={state} />)}
        </span>
      </span>
      <span className="ledger-step">
        <span className="sr-only">Musicians joined: </span>{joined > 0 && <b>{`${joined} of ${Math.max(booking.expectedMembers, joined)} joined`}</b>}
        <small>{!joined ? "Not joined yet" : !needed ? "" : signed >= needed ? needed === 1 ? "Signed" : "All signed" : signed ? `${signed} of ${needed} signed` : "Not signed"}</small>
      </span>
      <span className="ledger-step ledger-fee"><span className="sr-only">Fee: </span><b>{total > 0 ? money(total) : "–"}</b></span>
    </>;
  };

  return (
    <section className="calm-page calm-board" aria-labelledby="calm-board-title">
      <header className="calm-head"><div>
        <h1 id="calm-board-title">{needing ? `${countWord(needing)} of ${countWord(Math.max(active, needing)).toLowerCase()} bookings ${needing === 1 ? "needs" : "need"} you` : "No booking needs you"}</h1>
      </div></header>
      <div className="board-bar">
        <div className="desk-segments" role="group" aria-label="Show bookings">
          {boardFilters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}<span>{counts[id]}</span>
          </button>)}
        </div>
        <SearchField label="Find a booking" placeholder="Act or contact" value={query} onChange={setQuery} />
      </div>
      <p className="sr-only" role="status">{shown.length} {shown.length === 1 ? "booking" : "bookings"} shown</p>
      {shown.length ? <div className="board-ledger">
        {months.map(({ title, items }) => <section key={title} className="desk-card"><h2>{title}</h2><ul aria-label={title}>
          {items.map((booking) => {
            const open = Boolean(panel) && booking.id === selectedId;
            return <li key={booking.id} data-open={open || undefined}>
              <button type="button" className="board-row" data-cancelled={booking.cancelled || undefined}
                aria-expanded={panel ? open : undefined} aria-controls={open ? "board-panel" : undefined}
                aria-haspopup={panel ? undefined : "dialog"} onClick={(event) => { if (panel) holdRow(event.currentTarget); if (open) onClose(); else onOpen(booking.id); }}>
                <RowDate date={booking.date} today={day} /><RowPicture booking={booking} />
                <RowWhat name={booking.act} date={booking.date} hours={showTimes(booking)} today={day} />
                {cells(booking)}
              </button>
              <span className="ledger-action">{renderAction(booking)}</span>
              {panel && <RowFold open={open}>{open && <div id="board-panel" className="board-panel" role="region" aria-label="Selected booking">{panel(booking)}</div>}</RowFold>}
            </li>;
          })}
        </ul></section>)}
        {more && <div ref={end} aria-hidden="true" />}
      </div> : <div className="board-none desk-card">
        <p>{needle ? `No bookings in this view match “${query.trim()}”.` : filter === "active" ? "No active bookings." : "No bookings in this view."}</p>
        {needle && filter !== "all" && counts.all > 0
          ? <button type="button" className="desk-soft" onClick={() => setFilter("all")}>Show all matching bookings</button>
          : filter === "active" && !needle ? <button type="button" className="calm-primary" onClick={onNew}>New booking</button> : null}
      </div>}
    </section>
  );
}

/** Keep the fixed scrim visible behind native dialogs, including in mobile Safari. */
const openDialogs = new Set<HTMLDialogElement>();
function markDialog(dialog: HTMLDialogElement, open: boolean) {
  if (open) openDialogs.add(dialog); else openDialogs.delete(dialog);
  if (openDialogs.size) document.documentElement.dataset.calmDialog = [...openDialogs].some((item) => item.dataset.bare) ? "bare" : "open";
  else delete document.documentElement.dataset.calmDialog;
}

export function CalmDialog({ label, about, title = false, onClose, children, wide = false, narrow = false, bare = false, busy = false, onPicture = false }: {
  label: string;
  /** Shows the label as a heading at the top, with a line about it under it. */
  title?: boolean;
  about?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  narrow?: boolean;
  bare?: boolean;
  busy?: boolean;
  /** The close button sits on a band's picture, so it is glass. */
  onPicture?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  const exit = useRef<Animation | null>(null);
  const dismiss = useRef(onClose);
  const pull = useRef<{ from: number; at: number; far: number }>(undefined);
  close.current = onClose;
  dismiss.current = () => {
    const dialog = ref.current;
    if (!dialog?.open || exit.current || busy) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !dialog.animate) {
      close.current();
      return;
    }
    // Start from the currently painted position if someone closes the dialog during its entrance.
    const style = getComputedStyle(dialog);
    const from = { opacity: style.opacity, translate: style.translate };
    for (const animation of dialog.getAnimations()) animation.cancel();
    dialog.inert = true;
    // The page behind comes back while the window leaves.
    markDialog(dialog, false);
    // New booking covers the whole screen, so it slides away like a sheet on every screen.
    const phone = bare || window.matchMedia("(max-width: 820px)").matches;
    const animation = dialog.animate(
      [from, phone ? { opacity: 1, translate: "0 100%" } : { opacity: 0, translate: "0 12px" }],
      { duration: bare ? 380 : phone ? 280 : 180, easing: style.getPropertyValue(phone ? "--calm-sheet" : "--calm-glide").trim() || "ease-out", fill: "forwards" },
    );
    exit.current = animation;
    animation.onfinish = () => close.current();
  };
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) openDialog(dialog);
    // Over another window, this one dims it.
    if (openDialogs.size) dialog.dataset.over = "true";
    markDialog(dialog, true);
    // The heading is read first, before the close button.
    dialog.querySelector<HTMLElement>("[data-window-title]")?.focus({ preventScroll: true });
    // A second Escape makes the browser close the window at once, in the middle of the movement.
    const closed = () => { if (exit.current?.onfinish) { exit.current.onfinish = null; close.current(); } };
    const cancel = (event: Event) => { event.preventDefault(); dismiss.current(); };
    dialog.addEventListener("cancel", cancel);
    dialog.addEventListener("close", closed);
    return () => {
      markDialog(dialog, false);
      dialog.removeEventListener("cancel", cancel);
      dialog.removeEventListener("close", closed);
      if (exit.current) {
        exit.current.onfinish = null;
        exit.current.cancel();
        exit.current = null;
        dialog.inert = false;
      }
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className="calm-dialog" data-wide={wide || undefined} data-narrow={narrow || undefined} data-bare={bare || undefined} aria-label={label}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss.current(); }}>
      <div className="calm-dialog-body">
        {/* Only the grip can be pulled, so a swipe on the booking still scrolls it. The X does the same for everyone else. */}
        {!bare && <div className="calm-sheet-grip" aria-hidden="true"
          onPointerDown={(event) => {
            if (!event.isPrimary || busy || exit.current || ref.current?.getAnimations().length) return;
            pull.current = { from: event.clientY, at: event.timeStamp, far: 0 };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (!pull.current || !ref.current) return;
            pull.current.far = Math.max(0, event.clientY - pull.current.from);
            ref.current.style.translate = `0 ${pull.current.far}px`;
          }}
          onLostPointerCapture={(event) => {
            const dialog = ref.current, pulled = pull.current;
            pull.current = undefined;
            if (!dialog || !pulled?.far) return;
            const quick = pulled.far > 24 && pulled.far / Math.max(1, event.timeStamp - pulled.at) > 0.11;
            if (quick || pulled.far > dialog.offsetHeight * 0.35) { dismiss.current(); return; }
            dialog.style.translate = "";
            if (!matchMedia("(prefers-reduced-motion: reduce)").matches) dialog.animate([{ translate: `0 ${pulled.far}px` }, { translate: "0 0" }], { duration: 280, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
          }} />}
        <button type="button" className={onPicture ? "calm-close glass" : "calm-close"} aria-label="Close" disabled={busy} onClick={() => dismiss.current()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        {title && <header className="window-head"><h2 data-window-title tabIndex={-1}>{label}</h2>{about && <p>{about}</p>}</header>}
        {children}
      </div>
    </dialog>
  );
}
