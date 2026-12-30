"use client";

import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { amountHint, parseKroner } from "@/lib/amount";
import { nightOrder, showTimes } from "@/lib/calendar-view";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { countWord } from "@/lib/headline";
import { money, tariffWarning, today } from "@/lib/model";
import type { View } from "./BookingParts";
import { bookingSteps, stepNames } from "@/lib/booking-steps";
import { bandPicture } from "@/lib/band-gradient";
import { BandPicture } from "./BandPicture";
import { RowDate, RowPicture, RowStatus, RowWhat, StatusMark } from "./ShowRow";
import { NightPicker } from "./NightPicker";
import { StageGlass } from "./StageGlass";
import { SearchField } from "./WorkspaceChrome";
import { openDialog } from "./openDialog";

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
      const ready = booking.members.filter((member) => member.status === "Ready to pay").reduce((sum, member) => sum + member.amount, 0);
      [kind, text] = ["you", ready ? money(ready) + " to pay" : item.title];
    } else if (item.group === "venue") [kind, text] = ["you", booking.workflow.action === "sign" ? booking.workflow.label : item.cta ?? item.title];
    else [kind, text] = ["wait", item.title];
    return [booking.id, { kind, text }];
  }));
}

export const chevron = (side: "left" | "right") => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={side === "left" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} /></svg>;

export { StatusMark };

const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** Short enough to stay on one line with the time, so the picture on a phone never grows into the close button. */
const pictureDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const noon = (value: string) => new Date(value + "T12:00:00Z");

type BoardFilter = "active" | "you" | "wait" | "pencil" | "past" | "all";
const boardFilters: [BoardFilter, string][] = [
  ["active", "Active"], ["you", "Needs you"], ["wait", "Waiting"],
  ["pencil", "Not confirmed"], ["past", "Past"], ["all", "All"],
];

const panelWidth = "(min-width: 1180px)";
const watchPanelWidth = (changed: () => void) => {
  const media = matchMedia(panelWidth);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};

/** Wide enough to keep the selected booking open beside the list. Smaller screens open it in a window instead. */
export const useBookingPanel = () => useSyncExternalStore(watchPanelWidth, () => matchMedia(panelWidth).matches, () => false);

/** Every booking as one row with a column for each step, a month at a time. Its details open under the row. */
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
  const visible = bookings.filter((booking) => !booking.retentionArchived);
  const status = calmStatus(visible);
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
  const counts = Object.fromEntries(boardFilters.map(([id]) => [id, matching.filter((booking) => matches(booking, id)).length])) as Record<BoardFilter, number>;
  // An open booking keeps its row, also when its last step just took it out of the chosen view.
  const shown = visible.filter((booking) => (matching.includes(booking) && matches(booking, filter)) || (Boolean(panel) && booking.id === selectedId))
    .sort((a, b) => {
      if (!isDay(a.date) || !isDay(b.date)) return isDay(a.date) ? -1 : isDay(b.date) ? 1 : 0;
      return (filter === "past" || filter === "all" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
        || nightOrder(a).localeCompare(nightOrder(b));
    });
  const months: { title: string; items: View[] }[] = [];
  for (const booking of shown) {
    const title = isDay(booking.date) ? monthName.format(noon(booking.date)) : "Date to be agreed";
    if (months.at(-1)?.title === title) months.at(-1)!.items.push(booking);
    else months.push({ title, items: [booking] });
  }
  const needing = visible.filter((booking) => matches(booking, "you")).length, active = visible.filter((booking) => matches(booking, "active")).length;
  /** One text per step. The step it stands at says what it is waiting for. */
  const cells = (booking: View) => {
    const { kind, text } = status.get(booking.id)!, times = showTimes(booking);
    const { states, current, signed, needed, total } = bookingSteps(booking);
    const away = isDay(booking.date) ? Math.round((noon(booking.date).getTime() - noon(day).getTime()) / 86_400_000) : undefined;
    const texts = [
      booking.members.length ? `${booking.members.length} of ${Math.max(booking.expectedMembers, booking.members.length)} joined` : "Not joined yet",
      needed && states[1] !== "todo" ? `${signed} of ${needed} signed` : "Not yet",
      booking.confirmedAt ? "Played" : away === undefined ? "No date" : away === 0 ? `Tonight ${times?.start ?? ""}` : away === 1 ? "Tomorrow" : away > 1 ? `In ${away} days` : "Not confirmed",
      total > 0 ? kr(String(total / 100)) + (states[3] === "done" ? " paid" : "") : "No fee yet",
    ];
    if (current >= 0) texts[current] = text;
    return texts.map((value, index) => ({ value, now: index === current, kind: index === current ? kind : undefined }));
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
      {shown.length ? <div className="board-ledger desk-card">
        <div className="ledger-head" aria-hidden="true"><span>Night</span><span>Act</span><span>Musicians</span><span>Contract</span><span>Show</span><span>Payment</span></div>
        {months.map(({ title, items }) => <Fragment key={title}><h2>{title}</h2><ul aria-label={title}>
          {items.map((booking) => {
            const open = Boolean(panel) && booking.id === selectedId;
            return <li key={booking.id} data-open={open || undefined}>
              <button type="button" className="board-row" data-cancelled={booking.cancelled || undefined}
                aria-expanded={panel ? open : undefined} aria-controls={open ? "board-panel" : undefined}
                aria-haspopup={panel ? undefined : "dialog"} onClick={() => open ? onClose() : onOpen(booking.id)}>
                <RowDate date={booking.date} today={day} /><RowPicture booking={booking} />
                <RowWhat name={booking.act} date={booking.date} hours={showTimes(booking)} today={day} />
                {cells(booking).map((cell, index) => <span key={stepNames[index]} className="ledger-step" data-now={cell.now || undefined} data-kind={cell.kind}>
                  <span className="sr-only">{["Musicians", "Contract", "Show", "Payment"][index]}: </span>{cell.now ? <RowStatus kind={cell.kind!}>{cell.value}</RowStatus> : cell.value}</span>)}
              </button>
              <span className="ledger-action">{renderAction(booking)}</span>
              {open && panel && <div id="board-panel" className="board-panel" role="region" aria-label="Selected booking">{panel(booking)}</div>}
            </li>;
          })}
        </ul></Fragment>)}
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
    const phone = window.matchMedia("(max-width: 820px)").matches;
    const animation = dialog.animate(
      [from, phone ? { opacity: 1, translate: "0 100%" } : { opacity: 0, translate: "0 12px" }],
      { duration: phone ? 280 : 180, easing: style.getPropertyValue(phone ? "--calm-sheet" : "--calm-glide").trim() || "ease-out", fill: "forwards" },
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

type Answers = Record<"act" | "date" | "start" | "end" | "contactName" | "contactEmail" | "contactPhone" | "fee" | "ticketPrice" | "venueNotes" | "booker", string>;
const blank: Answers = { act: "", date: "", start: "", end: "", contactName: "", contactEmail: "", contactPhone: "", fee: "3150", ticketPrice: "", venueNotes: "", booker: "" };
const draftKey = "stagebook-calm-booking-draft";
/** Signing out leaves nothing about a band in this tab: not the unfinished booking, and not what was copied for a payment. */
export function clearBookingDraft() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key === draftKey || key.startsWith("stagebook-copied:")) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}
/** Puts a date in the next New booking, and keeps anything already typed there. */
export function startBookingOn(date: string) {
  try { sessionStorage.setItem(draftKey, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(draftKey) || "{}"), date })); } catch { /* storage unavailable */ }
}
const kr = (value: string) => ((parseKroner(value) ?? 0) / 100).toLocaleString("da-DK") + " kr.";
const largestAmount = 100_000_000; // øre, the most the booking accepts

type Step = { id: string; question: string; help?: string; fields: { name: keyof Answers; label: string; type?: string; optional?: boolean; missing?: string; placeholder?: string; area?: boolean; /** Lowest amount, in øre. */ min?: number }[] };
const steps: Step[] = [
  { id: "act", question: "What’s the act called?", fields: [{ name: "act", label: "Act name", missing: "the act’s name", placeholder: "Type the name" }] },
  { id: "date", question: "When do they play?", fields: [{ name: "date", label: "Show date", missing: "a date", type: "date" }] },
  { id: "time", question: "What time are they on stage?", fields: [{ name: "start", label: "Start", missing: "a start time", type: "time" }, { name: "end", label: "End", missing: "an end time", type: "time" }] },
  { id: "contact", question: "Who’s the band contact?", help: "They get the link to add the lineup.",
    fields: [{ name: "contactName", label: "Name", missing: "the contact’s name" }, { name: "contactEmail", label: "Email", missing: "the contact’s email", type: "email" }, { name: "contactPhone", label: "Phone", type: "tel", optional: true }] },
  { id: "fee", question: "What’s the fee per musician?", fields: [{ name: "fee", label: "Fee per musician, kr.", missing: "a fee", type: "amount", min: 1 }, { name: "ticketPrice", label: "Ticket price, kr.", type: "amount", min: 0, optional: true, placeholder: "0" }] },
  { id: "notes", question: "Anything the band should know?", help: "Optional. Load-in, parking, backline. Shown on their night sheet.",
    fields: [{ name: "venueNotes", label: "Notes for the band", area: true, optional: true, placeholder: "Load in from 18:30…" }] },
  { id: "booker", question: "Who booked it?", fields: [{ name: "booker", label: "Booked by", missing: "your name", placeholder: "Your name" }] },
];

/** New booking, one question at a time: type, press Enter, the next question appears. */
export function CalmNewBooking({ bookings, busy, error, onSave }: {
  bookings: View[];
  busy: boolean;
  error: string;
  onSave: (answers: Answers, tentative: boolean, id: string) => Promise<boolean>;
}) {
  // The booking keeps this id when it is saved, so its picture stays the same.
  const [id] = useState(() => crypto.randomUUID());
  const [answers, setAnswers] = useState<Answers>(() => {
    const start = { ...blank, booker: deviceName() };
    try { return { ...start, ...JSON.parse(sessionStorage.getItem(draftKey) || "{}") }; } catch { return start; }
  });
  const [step, setStep] = useState(0);
  const [stepDirection, setStepDirection] = useState<"forward" | "back">();
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const review = step === steps.length;
  const current = steps[step];
  useEffect(() => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(answers)); } catch { /* storage unavailable */ }
  }, [answers]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      // Someone who is already in a field keeps it. Otherwise a ticket price could end up in the fee.
      if (document.activeElement?.matches("input, textarea") && box.current?.contains(document.activeElement)) return;
      box.current?.querySelector<HTMLElement>("input, textarea, .calm-primary")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  function check(index: number) {
    const fields = Array.from(box.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? []);
    const invalid = fields.find((field) => !field.checkValidity());
    if (invalid) {
      invalid.focus();
      const missing = steps[index].fields.find((field) => field.name === invalid.name)?.missing;
      return invalid.validity.valueMissing && missing ? `Enter ${missing} to continue.` : invalid.validationMessage || "Check this answer.";
    }
    for (const field of steps[index]?.fields ?? []) {
      if (field.type !== "amount" || !answers[field.name].trim()) continue;
      const amount = parseKroner(answers[field.name]);
      if (amount !== null && amount >= (field.min ?? 0) && amount <= largestAmount) continue;
      fields.find((input) => input.name === field.name)?.focus();
      return amount === null ? amountHint : amount > largestAmount ? "Enter at most 1.000.000 kr." : "Enter a fee above 0 kr.";
    }
    if (steps[index]?.id === "time" && answers.start === answers.end) {
      fields.find((field) => field.name === "end")?.focus();
      return "The end time must differ from the start time.";
    }
    return "";
  }
  function moveStep(nextStep: number) {
    setStepDirection(nextStep > step ? "forward" : "back");
    setStep(nextStep);
  }
  function next() {
    const message = check(step);
    setProblem(message);
    if (!message) moveStep(Math.min(steps.length, step + 1));
  }
  async function save(tentative: boolean) {
    if (await onSave(answers, tentative, id)) {
      rememberDeviceName(answers.booker);
      try { sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
    }
  }
  const set = (name: keyof Answers) => (event: { target: { value: string } }) => {
    setProblem("");
    setAnswers((value) => ({ ...value, [name]: event.target.value }));
  };
  const optionalEmpty = current && current.fields.every((field) => field.optional && !answers[field.name].trim());
  const fee = parseKroner(answers.fee) ?? 0;
  const feeWarning = answers.date && fee > 0 ? tariffWarning(answers.date, fee) : "";
  const date = isDay(answers.date) ? longDay.format(noon(answers.date)) : "—";
  const pastDate = isDay(answers.date) && answers.date < today() ? "This date is in the past. Check the day and the year." : "";
  // The picture waits for the whole name, so it does not change with every letter.
  const band = { id, act: step > 0 ? answers.act : "" };
  const summary: [string, string, number][] = [
    ["Act", answers.act, 0], ["Date", date, 1], ["On stage", `${answers.start} to ${answers.end}`, 2],
    ["Band contact", [answers.contactName, answers.contactEmail, answers.contactPhone].filter(Boolean).join(" · "), 3],
    ["Fee", `${kr(answers.fee)} per musician · ticket ${kr(answers.ticketPrice || "0")}`, 4],
    ["Notes", answers.venueNotes || "None", 5], ["Booked by", answers.booker, 6],
  ];

  return (
    <div className="calm-flow" onKeyDown={(event) => {
      if (event.key !== "Enter" || event.nativeEvent.isComposing || review) return;
      const target = event.target as HTMLElement;
      if (target.tagName === "BUTTON") return;
      if (target.tagName === "TEXTAREA" && !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      next();
    }}>
      {/* The booking takes shape on the picture while the questions are answered. */}
      <div className="flow-picture today-stage" aria-hidden="true">
        <BandPicture booking={band} />
        <StageGlass picture={bandPicture(band)} className="stage-when">New booking</StageGlass>
        <StageGlass picture={bandPicture(band)} className="stage-panel"><div>
          <h2>{answers.act.trim() || "Your next show"}</h2>
          <p>{[isDay(answers.date) && pictureDay.format(noon(answers.date)), answers.start && (answers.end ? `${answers.start} to ${answers.end}` : answers.start)]
            .filter(Boolean).join(", ") || "Date and time to come"}</p>
          {step > 4 && fee > 0 && <p>{kr(answers.fee)} per musician</p>}
        </div></StageGlass>
      </div>
      <div className="flow-card">
      <div className="calm-flow-top">
        <p>New booking</p>
        <ol className="calm-progress" aria-label={review ? "Review" : `Question ${step + 1} of ${steps.length}`}>
          {steps.map((item, index) => <li key={item.id} data-state={index < step ? "done" : index === step ? "now" : undefined} />)}
        </ol>
        <p className="calm-flow-count">{review ? "Review" : `${step + 1} of ${steps.length}`}</p>
      </div>
      <div className="calm-flow-stage" ref={box}>
        {review ? <div className="calm-question" key="review" data-calm-step-motion={stepDirection}>
          <h2>Review booking</h2>
          {pastDate && <p className="calm-hint" role="status">{pastDate}</p>}
          <dl className="calm-summary">
            {summary.map(([label, value, index]) => <div key={label}>
              <dt>{label}</dt><dd>{value || "—"}</dd>
              <dd><button type="button" className="calm-link" aria-label={`Edit ${label.toLowerCase()}`} disabled={busy} onClick={() => moveStep(index)}>Edit</button></dd>
            </div>)}
          </dl>
          {feeWarning && <p className="calm-hint" role="status">{feeWarning}</p>}
          <p className="calm-hint">Not confirmed: it shows on the calendar, and nothing is sent until you confirm it.</p>
          <div className="calm-actions calm-save">
            <button type="button" className="calm-primary" disabled={busy} onClick={() => void save(false)}>{busy ? "Saving…" : "Save and email the band"}</button>
            <button type="button" className="calm-secondary" disabled={busy} onClick={() => void save(true)}>Save as not confirmed</button>
          </div>
        </div> : <div className="calm-question" key={current.id} data-step={current.id} data-calm-step-motion={stepDirection}>
          <h2><span aria-hidden="true">{step + 1} →</span>{current.question}</h2>
          {current.help && <p className="calm-help">{current.help}</p>}
          <div className="calm-fields" data-count={current.fields.length}>
            {current.fields.map((field) => {
              const props = {
                name: field.name, value: answers[field.name], onChange: set(field.name), required: !field.optional,
                placeholder: field.placeholder, "aria-label": current.fields.length === 1 ? field.label : undefined,
              };
              const input = field.area
                ? <textarea {...props} rows={3} maxLength={1000} className="calm-field" />
                : <input {...props} type={field.type === "amount" ? "text" : field.type ?? "text"} inputMode={field.type === "amount" ? "decimal" : undefined}
                  maxLength={field.type === "amount" ? 20 : field.type ? undefined : 300}
                  autoComplete="off" className="calm-field" />;
              return current.fields.length === 1 ? <div key={field.name}>{input}</div>
                : <label key={field.name}><span>{field.label}{field.optional && <i> optional</i>}</span>{input}</label>;
            })}
          </div>
          {current.id === "date" && pastDate && <p className="calm-hint" role="status">{pastDate}</p>}
          {current.id === "date" && <NightPicker value={answers.date} today={today()} bookings={bookings} onPick={(date) => set("date")({ target: { value: date } })} />}
          {current.id === "fee" && feeWarning && <p className="calm-hint" role="status">{feeWarning}</p>}
          <div className="calm-actions">
            <button type="button" className="calm-primary" onClick={next}>{optionalEmpty ? "Skip" : "OK"}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
            </button>
            <span className="calm-hint calm-enter">press <kbd>Enter ↵</kbd></span>
          </div>
        </div>}
        <p className="calm-error" role="alert">{problem || error}</p>
      </div>
      {step > 0 && <button type="button" className="calm-back" disabled={busy} onClick={() => { setProblem(""); moveStep(step - 1); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>Back
      </button>}
      </div>
    </div>
  );
}

