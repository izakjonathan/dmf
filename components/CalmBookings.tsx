"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { showTimes } from "@/lib/calendar-view";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { tariffWarning, today } from "@/lib/model";
import type { View } from "./BookingParts";
import { useLeadCardMotion } from "./CalmMotion";
import { dashboardTiles } from "./BookingDashboard";
import { PerformanceIdentity, ScoreArrow } from "./PerformanceScore";

/** The five statuses of the calm layout. Each has its own colour and shape, so it reads without colour too. */
export type CalmStatus = "you" | "problem" | "wait" | "pencil" | "done";
const statusNames: Record<CalmStatus, string> = {
  you: "Needs you", problem: "Problem", wait: "Waiting on band", pencil: "Not confirmed", done: "Done",
};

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
    else if (item.group === "venue") [kind, text] = ["you", item.cta ?? item.title];
    else [kind, text] = ["wait", item.title];
    return [booking.id, { kind, text }];
  }));
}

export function StatusMark({ kind }: { kind: CalmStatus }) {
  return <span className="calm-shape" data-kind={kind} aria-hidden="true" />;
}

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
const weekdayDate = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const noon = (value: string) => new Date(value + "T12:00:00Z");

const stepNames = ["Request", "Contract", "Show", "Payment"] as const;
type BoardFilter = "active" | "you" | "wait" | "pencil" | "past" | "all";
const boardFilters: [BoardFilter, string][] = [
  ["active", "Active"], ["you", "Needs you"], ["wait", "Waiting"],
  ["pencil", "Not confirmed"], ["past", "Past"], ["all", "All"],
];

/** Every booking as a card, a month at a time, with where it stands in its four steps. */
export function CalmBookingBoard({ bookings, onOpen, onNew }: {
  bookings: readonly View[];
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
  const shown = matching.filter((booking) => matches(booking, filter))
    .sort((a, b) => {
      if (!isDay(a.date) || !isDay(b.date)) return isDay(a.date) ? -1 : isDay(b.date) ? 1 : 0;
      return (filter === "past" || filter === "all" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (showTimes(a)?.start ?? "").localeCompare(showTimes(b)?.start ?? "");
    });
  const groups: { title: string; items: View[] }[] = [];
  for (const booking of shown) {
    const title = isDay(booking.date) ? monthName.format(noon(booking.date)) : "Date to be agreed";
    const group = groups.at(-1);
    if (group?.title === title) group.items.push(booking);
    else groups.push({ title, items: [booking] });
  }
  const active = visible.filter((booking) => matches(booking, "active")).length;
  const needsYou = visible.filter((booking) => matches(booking, "you")).length;

  return (
    <section className="calm-page calm-board" aria-labelledby="calm-board-title">
      <aside className="folio-booking-rail"><header className="calm-head">
        <div>
          <h1 id="calm-board-title">Bookings</h1>
          <div className="folio-booking-total"><strong>{active}</strong><span>active bookings<small>{needsYou === 0 ? "nothing needs you" : needsYou === 1 ? "1 needs you" : `${needsYou} need you`}</small></span></div>
        </div>
        <div className="calm-head-actions">
          <label className="board-search">
            <span className="sr-only">Find a booking</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" value={query} placeholder="Find a booking" onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
      </header>
      <div className="control-subtabs board-filters" role="group" aria-label="Show bookings">
        {boardFilters.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
          {(id === "you" || id === "wait" || id === "pencil") && <StatusMark kind={id} />}{label}<span className="board-count">{counts[id]}</span>
        </button>)}
      </div>
      </aside><div className="folio-booking-register"><p className="sr-only" role="status">{shown.length} {shown.length === 1 ? "booking" : "bookings"} shown</p>
      {groups.length ? groups.map((group) => (
        <section key={group.title} className="board-month" aria-labelledby={"board-" + group.title.replace(/\W+/g, "-")}>
          <h2 id={"board-" + group.title.replace(/\W+/g, "-")}>{group.title} <span>{group.items.length === 1 ? "1 show" : `${group.items.length} shows`}</span></h2>
          <div className="register-columns" aria-hidden="true"><span>Date</span><span>Performance</span><span>Next action / status</span><span className="register-stage-labels">{stepNames.map((name) => <span key={name}>{name}</span>)}</span><span></span></div>
          <ul className="board-grid">
            {Array.from(new Set(group.items.map((booking) => booking.date))).map((date) => (
              <li className="folio-date-group" key={date}>
                <div className="folio-date-stamp"><b>{isDay(date) ? Number(date.slice(8)) : "—"}</b><span>{date === day ? "Tonight" : isDay(date) ? weekday.format(noon(date)) : "No date"}</span></div>
                <ul className="folio-date-records">{group.items.filter((booking) => booking.date === date).map((booking) => {
              const { kind, text } = status.get(booking.id)!;
              const times = showTimes(booking);
              const { state } = dashboardTiles(booking, day);
              const steps = stepNames.map((_, index) => state(index));
              const now = steps.findIndex((step) => step === "current");
              return <li key={booking.id}>
                <button type="button" className="board-card" aria-label={booking.act + ", " + (isDay(booking.date) ? shortDay.format(noon(booking.date)) : "date to be agreed") + ", " + text} data-kind={kind} data-cancelled={booking.cancelled || undefined} onClick={() => onOpen(booking.id)}>
                  <PerformanceIdentity name={booking.act} meta={[times?.start && (times.end ? `${times.start}–${times.end}` : times.start), booking.members.length ? `${booking.members.length} musician${booking.members.length === 1 ? "" : "s"}` : "Lineup coming"].filter(Boolean).join(" · ")} />
                  <span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
                  <span className="board-progress"><span className="board-steps" role="img" aria-label={stepNames.map((name,index) => name + ": " + ({done:"Complete",current:"Current stage",todo:"Pending",off:"Not applicable"}[steps[index]])).join("; ")}>
                    {steps.map((step, index) => <i key={stepNames[index]} data-state={step} title={stepNames[index] + ": " + ({done:"Complete",current:"Current stage",todo:"Pending",off:"Not applicable"}[step])} aria-hidden="true">{step === "done" ? <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"><path d="m3 8 3 3 7-7" /></svg> : <span aria-hidden="true" />}</i>)}
                  </span>
                  {!booking.cancelled && <span className="board-step-name">{now < 0 ? "All steps complete" : stepNames[now]}</span>}</span>
                  <ScoreArrow />
                </button>
              </li>;
            })}</ul></li>
            ))}
          </ul>
        </section>
      )) : <div className="calm-empty">
        <p>{needle ? `No bookings in this view match “${query.trim()}”.` : filter === "active" ? "No active bookings." : "No bookings in this view."}</p>
        {needle && filter !== "all" && counts.all > 0
          ? <button type="button" className="focus-all" onClick={() => setFilter("all")}>Show all matching bookings</button>
          : filter === "active" && !needle ? <button type="button" className="calm-primary" onClick={onNew}>New booking</button> : null}
      </div>}</div>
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

export function CalmDialog({ label, onClose, children, wide = false, bare = false, busy = false }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  bare?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  const exit = useRef<Animation | null>(null);
  const dismiss = useRef(onClose);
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
    const animation = dialog.animate(
      [from, { opacity: 0, translate: bare ? "none" : "0 6px" }],
      { duration: 120, easing: "ease-in", fill: "forwards" },
    );
    exit.current = animation;
    animation.onfinish = () => close.current();
  };
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    markDialog(dialog, true);
    const cancel = (event: Event) => { event.preventDefault(); dismiss.current(); };
    dialog.addEventListener("cancel", cancel);
    return () => {
      markDialog(dialog, false);
      dialog.removeEventListener("cancel", cancel);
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
    <dialog ref={ref} className="calm-dialog" data-wide={wide || undefined} data-bare={bare || undefined} aria-label={label}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss.current(); }}>
      <div className="calm-dialog-body">
        <button type="button" className="calm-close" aria-label="Close" disabled={busy} onClick={() => dismiss.current()}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        {children}
      </div>
    </dialog>
  );
}

type Answers = Record<"act" | "date" | "start" | "end" | "contactName" | "contactEmail" | "contactPhone" | "fee" | "ticketPrice" | "venueNotes" | "booker", string>;
const blank: Answers = { act: "", date: "", start: "", end: "", contactName: "", contactEmail: "", contactPhone: "", fee: "3150", ticketPrice: "", venueNotes: "", booker: "" };
const draftKey = "stagebook-calm-booking-draft";
const kr = (value: string) => Number(value).toLocaleString("da-DK") + " kr.";

type Step = { id: string; question: string; help?: string; fields: { name: keyof Answers; label: string; type?: string; optional?: boolean; placeholder?: string; area?: boolean; min?: string }[] };
const steps: Step[] = [
  { id: "act", question: "What’s the act called?", fields: [{ name: "act", label: "Act name", placeholder: "Type the name" }] },
  { id: "date", question: "When do they play?", fields: [{ name: "date", label: "Show date", type: "date" }] },
  { id: "time", question: "What time are they on stage?", fields: [{ name: "start", label: "Start", type: "time" }, { name: "end", label: "End", type: "time" }] },
  { id: "contact", question: "Who’s the band contact?", help: "They get the link to add the lineup.",
    fields: [{ name: "contactName", label: "Name" }, { name: "contactEmail", label: "Email", type: "email" }, { name: "contactPhone", label: "Phone", type: "tel", optional: true }] },
  { id: "fee", question: "What’s the fee per musician?", fields: [{ name: "fee", label: "Fee per musician, kr.", type: "number", min: "1" }, { name: "ticketPrice", label: "Ticket price, kr.", type: "number", min: "0" }] },
  { id: "notes", question: "Anything the band should know?", help: "Optional. Load-in, parking, backline. Shown on their night sheet.",
    fields: [{ name: "venueNotes", label: "Notes for the band", area: true, optional: true, placeholder: "Load in from 18:30…" }] },
  { id: "booker", question: "Who booked it?", fields: [{ name: "booker", label: "Booked by", placeholder: "Your name" }] },
];

/** New booking, one question at a time: type, press Enter, the next question appears. */
export function CalmNewBooking({ busy, error, onSave }: {
  busy: boolean;
  error: string;
  onSave: (answers: Answers, tentative: boolean) => Promise<boolean>;
}) {
  const [answers, setAnswers] = useState<Answers>(() => {
    try { return { ...blank, ...JSON.parse(sessionStorage.getItem(draftKey) || "{}") }; } catch { return blank; }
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
      box.current?.querySelector<HTMLElement>("input, textarea, .calm-primary")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  function check(index: number) {
    const fields = Array.from(box.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea") ?? []);
    const invalid = fields.find((field) => !field.checkValidity());
    if (invalid) {
      invalid.focus();
      const label = steps[index].fields.find((field) => field.name === invalid.name)?.label;
      return invalid.validity.valueMissing && label ? `Enter ${label.toLowerCase()} to continue.` : invalid.validationMessage || "Check this answer.";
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
    if (await onSave(answers, tentative)) {
      try { sessionStorage.removeItem(draftKey); } catch { /* storage unavailable */ }
    }
  }
  const set = (name: keyof Answers) => (event: { target: { value: string } }) => {
    setProblem("");
    setAnswers((value) => ({ ...value, [name]: event.target.value }));
  };
  const optionalEmpty = current && current.fields.every((field) => field.optional && !answers[field.name].trim());
  const fee = Math.round(Number(answers.fee) * 100);
  const feeWarning = answers.date && fee > 0 ? tariffWarning(answers.date, fee) : "";
  const date = isDay(answers.date) ? longDay.format(noon(answers.date)) : "—";
  const summary: [string, string, number][] = [
    ["Act", answers.act, 0], ["Date", date, 1], ["On stage", `${answers.start} to ${answers.end}`, 2],
    ["Band contact", [answers.contactName, answers.contactEmail, answers.contactPhone].filter(Boolean).join(" · "), 3],
    ["Fee", `${kr(answers.fee)} per musician${answers.ticketPrice ? ` · ticket ${kr(answers.ticketPrice)}` : ""}`, 4],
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
          <dl className="calm-summary">
            {summary.map(([label, value, index]) => <div key={label}>
              <dt>{label}</dt><dd>{value || "—"}</dd>
              <dd><button type="button" className="calm-link" aria-label={`Edit ${label.toLowerCase()}`} disabled={busy} onClick={() => moveStep(index)}>Edit</button></dd>
            </div>)}
          </dl>
          {feeWarning && <p className="calm-hint" role="status">{feeWarning}</p>}
          <div className="calm-actions">
            <button type="button" className="calm-primary" disabled={busy} onClick={() => void save(false)}>{busy ? "Saving…" : "Save and email the band"}</button>
            <button type="button" className="calm-secondary" disabled={busy} onClick={() => void save(true)}>Save as not confirmed</button>
          </div>
          <p className="calm-hint">Not confirmed: it shows on the calendar, and nothing is sent until you confirm it.</p>
        </div> : <div className="calm-question" key={current.id} data-calm-step-motion={stepDirection}>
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
                : <input {...props} type={field.type ?? "text"} min={field.min} maxLength={field.type ? undefined : 300}
                  autoComplete="off" className="calm-field" />;
              return current.fields.length === 1 ? <div key={field.name}>{input}</div>
                : <label key={field.name}><span>{field.label}{field.optional && <i> optional</i>}</span>{input}</label>;
            })}
          </div>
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
  );
}


const gridIcon = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>;
const stackIcon = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="8" width="14" height="12" rx="3" /><path d="M8 4h8" /></svg>;

/** Today's things to do: the one that needs you next as a card, the rest stacked behind it, or all of them as a grid. */
export function TodoDeck({ bookings, onOpen, onNew, renderAction, describe }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  onNew: () => void;
  /** The button that does the next step for a booking, or null when the step needs the booking open. */
  renderAction: (booking: View) => ReactNode;
  /** One sentence saying what is needed. */
  describe: (booking: View) => string;
}) {
  const day = today();
  const visible = bookings.filter((booking) => !booking.retentionArchived && !booking.cancelled);
  const status = calmStatus(visible);
  const byDate = (a: View, b: View) => a.date.localeCompare(b.date);
  const todo = visible.filter((booking) => ["you", "problem"].includes(status.get(booking.id)!.kind)).sort(byDate);
  const [later, setLater] = useState<string[]>([]);
  const queue = [...todo.filter((booking) => !later.includes(booking.id)), ...later.flatMap((id) => todo.filter((booking) => booking.id === id))];
  const current = queue[0];
  const [layout, setLayout] = useState<"stack" | "grid">(() => {
    try { return localStorage.getItem("stagebook-focus-view") === "grid" ? "grid" : "stack"; } catch { return "stack"; }
  });
  const { card: frontCard, rememberPosition: rememberFront } = useLeadCardMotion<HTMLElement>(layout);
  const focusAfterLater = useRef(false);
  useLayoutEffect(() => {
    if (!focusAfterLater.current) return;
    focusAfterLater.current = false;
    frontCard.current?.focus({ preventScroll: true });
  }, [current?.id, frontCard]);
  const next = visible.filter((booking) => isDay(booking.date) && booking.date >= day).sort(byDate)[0];
  const when = (booking: View) => {
    const times = showTimes(booking);
    const date = !isDay(booking.date) ? "Date to be agreed" : booking.date === day ? "Tonight"
      : shortDay.format(noon(booking.date));
    return [date, times?.start && (times.end ? `${times.start} to ${times.end}` : times.start)].filter(Boolean).join(" · ");
  };

  const switchLayout = () => {
    const value = layout === "stack" ? "grid" : "stack";
    try { localStorage.setItem("stagebook-focus-view", value); } catch { /* storage unavailable */ }
    rememberFront();
    setLayout(value);
  };
  const card = (booking: View, stacked: boolean) => {
    const { kind } = status.get(booking.id)!;
    const action = renderAction(booking);
    return <article key={booking.id} ref={booking.id === current?.id ? frontCard : undefined} className="focus-card" aria-labelledby={"focus-act-" + booking.id} data-layout={stacked ? "stack" : "grid"}
      tabIndex={0} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(booking.id); } }}
      onClick={(event) => {
        // The whole card opens the booking; its own buttons and links keep their job.
        if ((event.target as HTMLElement).closest("button, a, input, select, textarea, label")) return;
        onOpen(booking.id);
      }}>
      <div className="focus-card-top">
        <span>{when(booking)}</span>
        <span className="focus-chip" data-kind={kind}><StatusMark kind={kind} />{kind === "problem" ? "Problem" : "Needs you"}</span>
      </div>
      <h2 id={"focus-act-" + booking.id}>{booking.act}</h2>
      <p className="focus-task">{describe(booking)}</p>
      {(action || stacked) && <div className="focus-card-actions">
        {action ?? <button type="button" className="calm-primary" aria-haspopup="dialog" onClick={() => onOpen(booking.id)}>Open booking</button>}
        {stacked && queue.length > 1 && <button type="button" className="focus-quiet"
          onClick={(event) => {
            focusAfterLater.current = event.detail === 0;
            setLater((value) => [...value.filter((id) => id !== booking.id), booking.id]);
          }}>Later <span aria-hidden="true">→</span></button>}
      </div>}
    </article>;
  };

  return (
    <section className="focus-home todo-deck" data-layout={layout === "grid" && queue.length > 1 ? "grid" : "stack"} aria-labelledby="todo-title">
      <div className="focus-top">
        <h2 id="todo-title">Needs attention <span>{queue.length === 0 ? "" : layout === "grid" || queue.length === 1 ? queue.length : `1 of ${queue.length}`}</span></h2>
        {queue.length > 1 && <button type="button" className="focus-all focus-switch" aria-pressed={layout === "grid"} onClick={switchLayout}>
          {layout === "grid" ? <>{stackIcon}Stack</> : <>{gridIcon}Show all</>}
        </button>}
      </div>
      {layout === "grid" && queue.length > 1 ? <div className="focus-grid">{queue.map((booking) => card(booking, false))}</div>
        : <div className="focus-stage focus-deck" data-layers={queue.length > 1 ? Math.min(queue.length - 1, 2) : undefined}>
          {current ? card(current, true) : <article className="focus-card focus-done" data-layout="stack" aria-labelledby="focus-act">
            <h2 id="focus-act">Nothing needs you.</h2>
            <p className="focus-task">{next ? `Next up: ${next.act}, ${when(next).toLowerCase()}.` : "No upcoming bookings yet."}</p>
            <div className="focus-card-actions"><button type="button" className="calm-primary" onClick={onNew}>New booking</button></div>
          </article>}
        </div>}
    </section>
  );
}
