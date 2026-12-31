"use client";

import { useEffect, useRef, useState } from "react";
import { amountHint, parseKroner } from "@/lib/amount";
import { bandPicture } from "@/lib/band-gradient";
import { tariffWarning, today } from "@/lib/basics";
import { draftKey } from "@/lib/booking-draft";
import { isDay, longDayYear, noon } from "@/lib/day-format";
import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { BandPicture } from "./BandPicture";
import type { View } from "./BookingParts";
import { NightPicker } from "./NightPicker";
import { StageGlass } from "./StageGlass";

/** Short enough to stay on one line with the time, so the picture on a phone never grows into the close button. */
const pictureDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
type Answers = Record<"act" | "date" | "start" | "end" | "contactName" | "contactEmail" | "contactPhone" | "fee" | "ticketPrice" | "venueNotes" | "booker", string>;
const blank: Answers = { act: "", date: "", start: "", end: "", contactName: "", contactEmail: "", contactPhone: "", fee: "3150", ticketPrice: "", venueNotes: "", booker: "" };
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
  { id: "notes", question: "Anything the band should know?", help: "Optional",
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
  const date = isDay(answers.date) ? longDayYear.format(noon(answers.date)) : "—";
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
          <div className="calm-actions calm-save">
            <button type="button" className="calm-primary" disabled={busy} onClick={() => void save(false)}>{busy ? "Saving…" : "Save and email the band"}</button>
            <button type="button" className="calm-secondary" disabled={busy} onClick={() => void save(true)}>Save as not confirmed</button>
          </div>
          <p className="calm-hint">Not confirmed: nothing is emailed until you confirm.</p>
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

