"use client";

import { useEffect, useRef, useState, ViewTransition, type ReactNode } from "react";
import { animate, reducedMotion } from "./Motion";
import { showTimes } from "@/lib/calendar-view";
import { bookingQueueItems } from "@/lib/booking-workbench";
import { tariffWarning, today } from "@/lib/model";
import type { View } from "./BookingParts";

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

/** The calm home: a headline, status filters and roomy booking rows. */
export function CalmBookingList({ bookings, onOpen, onNew }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [filter, setFilter] = useState<CalmStatus | "all">("all");
  const day = today();
  const visible = bookings.filter((booking) => !booking.retentionArchived);
  const status = calmStatus(visible);
  const counts = { you: 0, problem: 0, wait: 0, pencil: 0, done: 0 } as Record<CalmStatus, number>;
  for (const booking of visible) counts[status.get(booking.id)!.kind]++;
  const shown = visible
    .filter((booking) => {
      const kind = status.get(booking.id)!.kind;
      return filter === "all" ? kind !== "done" : kind === filter;
    })
    .sort((a, b) => filter === "done" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
  const groups: { title: string; items: View[] }[] = [];
  for (const booking of shown) {
    const title = isDay(booking.date) ? monthName.format(noon(booking.date)) : "Date to be agreed";
    const group = groups.at(-1);
    if (group?.title === title) group.items.push(booking);
    else groups.push({ title, items: [booking] });
  }
  const need = counts.you + counts.problem;
  const chips: (CalmStatus | "all")[] = ["all", "you", "problem", "wait", "pencil", "done"];

  return (
    <section className="calm-home" aria-labelledby="calm-headline">
      <header className="calm-head">
        <div>
          <h1 id="calm-headline">All bookings</h1>
          <p>{need === 0 ? "Nothing needs you" : need === 1 ? "1 booking needs you" : `${need} bookings need you`} · {longDay.format(noon(day))}</p>
        </div>
      </header>
      <div className="calm-chips" role="group" aria-label="Show bookings by status">
        {chips.filter((chip) => chip === "all" || counts[chip] > 0 || chip === filter).map((chip) => (
          <button key={chip} type="button" className="calm-chip" aria-pressed={filter === chip} onClick={() => setFilter(chip)}>
            {chip !== "all" && <StatusMark kind={chip} />}
            {chip === "all" ? "All" : statusNames[chip]}
            <b>{chip === "all" ? visible.length - counts.done : counts[chip]}</b>
          </button>
        ))}
      </div>
      {groups.length ? groups.map((group) => (
        <section key={group.title} className="calm-group" aria-label={group.title}>
          <h2>{group.title}</h2>
          <ul className="calm-list">
            {group.items.map((booking) => {
              const { kind, text } = status.get(booking.id)!;
              const times = showTimes(booking);
              return <li key={booking.id}>
                <button type="button" className="calm-row" data-cancelled={booking.cancelled || undefined} onClick={() => onOpen(booking.id)}>
                  <span className="calm-date">
                    <b>{isDay(booking.date) ? Number(booking.date.slice(8)) : "—"}</b>
                    <small>{booking.date === day ? "Tonight" : isDay(booking.date) ? weekday.format(noon(booking.date)) : ""}</small>
                  </span>
                  <span className="calm-name">
                    <strong>{booking.act}</strong>
                    <small>{[times?.start, booking.tentative ? "pencilled in" : booking.members.length
                      ? `${booking.members.length} musician${booking.members.length === 1 ? "" : "s"}` : "lineup coming"].filter(Boolean).join(" · ")}</small>
                  </span>
                  <span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
                  <svg className="calm-chevron" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
                </button>
              </li>;
            })}
          </ul>
        </section>
      )) : <div className="calm-empty">
        <p>{filter === "all" ? "No upcoming bookings." : `Nothing under ${statusNames[filter as CalmStatus].toLowerCase()}.`}</p>
        {filter === "all" && <button type="button" className="calm-primary" onClick={onNew}>New booking</button>}
      </div>}
    </section>
  );
}

/** A native modal dialog over a dimmed, blurred page. Esc, the close button or a click outside closes it. */
/** Open dialogs, so the page behind them is blurred and dimmed while any one is open. Set on <html>, so it works in every browser. */
const openDialogs = new Set<HTMLDialogElement>();
function markDialog(dialog: HTMLDialogElement, open: boolean) {
  if (open) openDialogs.add(dialog); else openDialogs.delete(dialog);
  if (openDialogs.size) document.documentElement.dataset.calmDialog = [...openDialogs].some((item) => item.dataset.bare) ? "bare" : "open";
  else delete document.documentElement.dataset.calmDialog;
}

export function CalmDialog({ label, onClose, children, wide = false, bare = false }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  bare?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const close = useRef(onClose);
  // Play the closing animation first, then let the parent remove the dialog.
  close.current = () => {
    if (closing) return;
    if (reducedMotion()) { onClose(); return; }
    setClosing(true);
    if (ref.current) markDialog(ref.current, false);
    window.setTimeout(onClose, 200);
  };
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    markDialog(dialog, true);
    const cancel = (event: Event) => { event.preventDefault(); close.current(); };
    dialog.addEventListener("cancel", cancel);
    return () => {
      markDialog(dialog, false);
      dialog.removeEventListener("cancel", cancel);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} className="calm-dialog" data-wide={wide || undefined} data-bare={bare || undefined} data-closing={closing || undefined} aria-label={label}
      onClick={(event) => { if (event.target === event.currentTarget) close.current(); }}>
      <div className="calm-dialog-body">
        <button type="button" className="calm-close" aria-label="Close" onClick={() => close.current()}>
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
    if (invalid) return invalid.validity.valueMissing ? "Fill this in to continue." : invalid.validationMessage || "Check this answer.";
    if (steps[index]?.id === "time" && answers.start === answers.end) return "The end time must differ from the start time.";
    return "";
  }
  function next() {
    const message = check(step);
    setProblem(message);
    if (!message) animate("step-forward", () => setStep((value) => Math.min(steps.length, value + 1)));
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
      if (event.key !== "Enter" || review) return;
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
        <ViewTransition key={review ? "review" : current.id} default="none"
          enter={{ "step-forward": "step-forward", "step-back": "step-back", default: "none" }}
          exit={{ "step-forward": "step-forward", "step-back": "step-back", default: "none" }}>
        {review ? <div className="calm-question" key="review">
          <h2>All set. Send it?</h2>
          <dl className="calm-summary">
            {summary.map(([label, value, index]) => <div key={label}>
              <dt>{label}</dt><dd>{value || "—"}</dd>
              <dd><button type="button" className="calm-link" onClick={() => animate("step-back", () => setStep(index))}>Edit</button></dd>
            </div>)}
          </dl>
          {feeWarning && <p className="calm-hint" role="status">{feeWarning}</p>}
          <div className="calm-actions">
            <button type="button" className="calm-primary" disabled={busy} onClick={() => void save(false)}>{busy ? "Saving…" : "Save and email the band"}</button>
            <button type="button" className="calm-secondary" disabled={busy} onClick={() => void save(true)}>Save as not confirmed</button>
          </div>
          <p className="calm-hint">Not confirmed: it shows on the calendar, and nothing is sent until you confirm it.</p>
        </div> : <div className="calm-question" key={current.id}>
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
        </ViewTransition>
        <p className="calm-error" role="alert">{problem || error}</p>
      </div>
      {step > 0 && <button type="button" className="calm-back" onClick={() => { setProblem(""); animate("step-back", () => setStep(step - 1)); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg>Back
      </button>}
    </div>
  );
}


/** How a to-do card moves: it morphs between the stack and the grid, and slides away when put off till later. */
const cardMotion = {
  default: "none",
  share: { "focus-layout": "calm-morph", "focus-later": "calm-morph", default: "none" },
  enter: { "focus-layout": "calm-pop", "focus-later": "calm-card-in", default: "none" },
  exit: { "focus-layout": "calm-fade-out", "focus-later": "calm-card-out", default: "none" },
} as const;
/** How many cards in a grid morph; the rest just appear, so long lists stay fast. */
const morphLimit = 8;
const tileMotion = {
  default: "none",
  share: { "coming-layout": "calm-morph", default: "none" },
  enter: { "coming-layout": "calm-pop", default: "none" },
  exit: { "coming-layout": "calm-fade-out", default: "none" },
} as const;

const gridIcon = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>;
const stackIcon = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="8" width="14" height="12" rx="3" /><path d="M8 4h8" /></svg>;

/** Direction D: the one thing to do next, as a card, with the rest stacked behind it and what's coming up, stacked or as a grid. */
export function FocusHome({ bookings, onOpen, onNew, onShowAll, renderAction, describe }: {
  bookings: readonly View[];
  onOpen: (id: string) => void;
  onNew: () => void;
  onShowAll: () => void;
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
  const behind = queue.slice(1, 3);
  const coming = visible.filter((booking) => booking.id !== current?.id && status.get(booking.id)!.kind !== "done" &&
    (!isDay(booking.date) || booking.date >= day)).sort(byDate);
  const when = (booking: View) => {
    const times = showTimes(booking);
    const date = !isDay(booking.date) ? "Date to be agreed" : booking.date === day ? "Tonight"
      : shortDay.format(noon(booking.date));
    return [date, times?.start && (times.end ? `${times.start} to ${times.end}` : times.start)].filter(Boolean).join(" · ");
  };
  const shortWhen = (booking: View) => {
    const times = showTimes(booking);
    const date = !isDay(booking.date) ? "No date" : booking.date === day ? "Tonight"
      : weekdayDate.format(noon(booking.date));
    return [date, times?.start].filter(Boolean).join(" · ");
  };

  const [layout, setLayout] = useState<"stack" | "grid">(() => {
    try { return localStorage.getItem("stagebook-focus-view") === "grid" ? "grid" : "stack"; } catch { return "stack"; }
  });
  const switchLayout = () => {
    const next = layout === "stack" ? "grid" : "stack";
    try { localStorage.setItem("stagebook-focus-view", next); } catch { /* storage unavailable */ }
    animate("focus-layout", () => setLayout(next));
  };
  const card = (booking: View, stacked: boolean, morph = true) => {
    const { kind } = status.get(booking.id)!;
    const action = renderAction(booking);
    const article = <article key={booking.id} className="focus-card" aria-labelledby={"focus-act-" + booking.id} data-layout={stacked ? "stack" : "grid"}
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
      {(action || (stacked && queue.length > 1)) && <div className="focus-card-actions">
        {action}
        {stacked && queue.length > 1 && <button type="button" className="focus-quiet"
          onClick={() => animate("focus-later", () => setLater((value) => [...value.filter((id) => id !== booking.id), booking.id]))}>Later →</button>}
      </div>}
    </article>;
    // Only the first few cards take part in the morph; with hundreds of bookings, naming every card would make each switch slow.
    return morph ? <ViewTransition key={booking.id} name={"focus-" + booking.id} {...cardMotion}>{article}</ViewTransition> : article;
  };

  const [comingLayout, setComingLayout] = useState<"stack" | "grid">(() => {
    try { return localStorage.getItem("stagebook-coming-view") === "grid" ? "grid" : "stack"; } catch { return "stack"; }
  });
  const switchComing = () => {
    const next = comingLayout === "stack" ? "grid" : "stack";
    try { localStorage.setItem("stagebook-coming-view", next); } catch { /* storage unavailable */ }
    animate("coming-layout", () => setComingLayout(next));
  };
  const tile = (booking: View, morph = true) => {
    const { kind, text } = status.get(booking.id)!;
    const button = <button key={booking.id} type="button" className="focus-tile" data-kind={kind} onClick={() => onOpen(booking.id)}>
      <span className="focus-tile-when">{shortWhen(booking)}</span>
      <b>{booking.act}</b>
      <span className="calm-status" data-kind={kind}><StatusMark kind={kind} />{text}</span>
    </button>;
    return morph ? <ViewTransition key={booking.id} name={"coming-" + booking.id} {...tileMotion}>{button}</ViewTransition> : button;
  };

  return (
    <section className="focus-home" aria-labelledby="focus-title">
      <header className="calm-head">
        <div>
          <h1 id="focus-title">Things to do</h1>
          <p>{queue.length === 0 ? "Nothing needs you" : queue.length === 1 ? "1 booking needs you"
            : layout === "grid" ? `${queue.length} bookings need you` : `1 of ${queue.length} bookings that need you`}</p>
        </div>
        <span className="calm-head-actions">
          {queue.length > 1 && <button type="button" className="focus-all focus-switch" aria-pressed={layout === "grid"} onClick={switchLayout}>
            {layout === "grid"
              ? <>{stackIcon}Stack</>
              : <>{gridIcon}Show all</>}
          </button>}
          <button type="button" className="focus-all" onClick={onShowAll}>All bookings</button>
        </span>
      </header>
      {layout === "grid" && queue.length > 1 ? <div className="focus-grid">{queue.map((booking, index) => card(booking, false, index < morphLimit))}</div>
        : <div className="focus-stage">
          {behind.map((booking, index) => <ViewTransition key={booking.id} name={"focus-" + booking.id} {...cardMotion}>
            <div className="focus-peek" data-kind={status.get(booking.id)!.kind} data-depth={index + 1} aria-hidden="true" /></ViewTransition>)}
          {current ? card(current, true) : <article className="focus-card focus-done" aria-labelledby="focus-act">
            <h2 id="focus-act">Nothing needs you.</h2>
            <p className="focus-task">{coming[0] ? `Next up: ${coming[0].act}, ${when(coming[0]).toLowerCase()}.` : "No upcoming bookings yet."}</p>
            <div className="focus-card-actions"><button type="button" className="calm-primary" onClick={onNew}>New booking</button></div>
          </article>}
        </div>}
      {coming.length > 0 && <section className="focus-coming" aria-labelledby="focus-coming" data-layout={comingLayout}>
        <div className="focus-top">
          <h2 id="focus-coming">Coming up <span>{coming.length}</span></h2>
          {coming.length > 1 && <button type="button" className="focus-all focus-switch" aria-pressed={comingLayout === "grid"} onClick={switchComing}>
            {comingLayout === "grid" ? <>{stackIcon}Stack</> : <>{gridIcon}Show all</>}
          </button>}
        </div>
        {comingLayout === "grid" || coming.length === 1 ? <ul className="focus-coming-grid">{coming.map((booking, index) => <li key={booking.id}>{tile(booking, index < morphLimit)}</li>)}</ul>
          : <div className="focus-coming-stack">
            {coming.slice(1, 3).map((booking, index) => <ViewTransition key={booking.id} name={"coming-" + booking.id} {...tileMotion}>
              <div className="focus-tile-peek" data-depth={index + 1} aria-hidden="true" /></ViewTransition>)}
            {tile(coming[0])}
            <p>{coming.length - 1} more after this</p>
          </div>}
      </section>}
    </section>
  );
}
