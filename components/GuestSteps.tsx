"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFieldMessage } from "./FieldMessage";
import type { SensitiveDetails } from "./RevealSensitive";

type Answers = Record<string, string>;
export type GuestStep = {
  /** One word, for the line at the top. */
  name: string;
  title: string;
  hint?: ReactNode;
  children: ReactNode;
  /** What the last step repeats, so it can be checked before it is sent. */
  review?: (answers: Answers) => [string, string | undefined][];
};

/**
 * A long form for a musician, one short step at a time. All fields stay in the one form, so going back keeps what was
 * typed and the last button sends everything at once. The last step repeats the answers of the others. The phone's own
 * back gesture goes one step back too, instead of losing the form.
 */
export function GuestSteps({ heading, headingId, note, steps, submit, busy, onSubmit }: {
  heading?: string;
  headingId?: string;
  note?: ReactNode;
  steps: GuestStep[];
  /** The words on the last button. */
  submit: string;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const titles = useRef<(HTMLElement | null)[]>([]);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const { onInvalid, message } = useFieldMessage();
  const moved = useRef(false), unwinding = useRef(false);
  /** How many steps the browser's back button can undo. */
  const depth = useRef(0);
  const last = steps.length - 1;
  const Title = heading ? "h3" : "h2";

  function show(target: number) {
    moved.current = true;
    if (form.current) setAnswers(Object.fromEntries([...new FormData(form.current)].map(([key, value]) => [key, String(value).trim()])));
    setStep(Math.min(Math.max(target, 0), last));
  }
  const showStep = useRef(show);
  showStep.current = show;

  useEffect(() => {
    history.replaceState({ ...history.state, guestStep: 0, guestDepth: 0 }, "");
    const back = ({ state }: PopStateEvent) => {
      depth.current = state?.guestDepth ?? 0;
      if (unwinding.current) unwinding.current = false;
      else showStep.current(state?.guestStep ?? 0);
    };
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, []);

  useEffect(() => {
    if (!moved.current) return;
    titles.current[step]?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: "start" });
  }, [step]);

  function move(target: number) {
    if (target > step) {
      depth.current += 1;
      history.pushState({ ...history.state, guestStep: target, guestDepth: depth.current }, "");
      show(target);
    } else if (depth.current >= step - target) history.go(target - step);
    else show(target);
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = [...event.currentTarget.elements].filter((field): field is HTMLInputElement => "checkValidity" in field && "name" in field);
    const stepOf = (field: Element) => Number(field.closest<HTMLElement>("[data-step]")?.dataset.step ?? step);
    const wrong = fields.find((field) => (step === last || stepOf(field) === step) && !field.validity.valid);
    if (wrong) {
      if (stepOf(wrong) !== step) {
        show(stepOf(wrong));
        requestAnimationFrame(() => requestAnimationFrame(() => wrong.reportValidity()));
      } else wrong.reportValidity();
      return;
    }
    if (step < last) { move(step + 1); return; }
    onSubmit(event);
    // The steps are over: the page before this one is one press away again.
    if (depth.current) { unwinding.current = true; history.go(-depth.current); }
  }

  return (
    <form ref={form} className="guest-form desk-card guest-steps" noValidate onSubmit={next} onInvalidCapture={onInvalid}>
      {message}
      {note}
      {heading && <h2 id={headingId} tabIndex={-1}>{heading}</h2>}
      {last > 0 && <ol className="guest-progress" aria-label="Steps">
        {steps.map(({ name }, index) => <li key={name} data-state={index < step ? "done" : index === step ? "current" : undefined} aria-current={index === step ? "step" : undefined}>
          {name}{index < step && <span className="sr-only"> (done)</span>}</li>)}
      </ol>}
      {steps.map(({ name, title, hint, children }, index) => <section key={name} className="guest-step" data-step={index} hidden={index !== step} aria-labelledby={`guest-step-${index}`}>
        <header>
          <Title id={`guest-step-${index}`} tabIndex={-1} ref={(element) => { titles.current[index] = element; }}>{title}</Title>
          {hint && <p className="guest-hint">{hint}</p>}
        </header>
        {index === last && last > 0 && steps.map(({ name: part, review }, target) => review && <section key={part} className="guest-check" aria-label={part}>
          <header><strong>{part}</strong><button type="button" className="desk-soft" aria-label={`Change ${part}`} onClick={() => move(target)}>Change</button></header>
          <dl>{review(answers).map(([label, value]) => value && <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </section>)}
        {children}
      </section>)}
      <div className="guest-step-buttons">
        {step > 0 && <button type="button" className="desk-soft" disabled={busy} onClick={() => move(step - 1)}>Back</button>}
        <button className="calm-primary" disabled={busy}>{step < last ? "Continue" : submit}</button>
      </div>
    </form>
  );
}

export const reviewPerson = (values: Answers): [string, string | undefined][] => [
  ["Legal name", values.name], ["Email", values.email], ["Phone", values.phone], ["Band", values.band], ["Address", values.address],
];

/** The CPR number is not repeated in full: someone may be looking over the musician's shoulder. */
export const reviewPayment = (masked?: SensitiveDetails) => (values: Answers): [string, string | undefined][] => [
  ["Paid to", values.payee === "Business" ? [values.businessType, values.cvr && `CVR ${values.cvr}`].filter(Boolean).join(", ") : "Me, as a person"],
  ["Charges VAT", values.vatRegistered],
  ["Lives in", values.payee === "Business" ? undefined : values.residence === "Abroad" ? values.country : "Denmark"],
  ["CPR number", values.payee === "Business" || values.residence === "Abroad" ? undefined : values.cpr ? values.cpr.slice(0, 6) + "-••••" : "The one on file"],
  ["Gender", values.gender],
  ["Bank account", values.iban || [values.registration, values.account].filter(Boolean).join(" ") || masked?.iban || masked?.account],
];

export const reviewShow = (values: Answers): [string, string | undefined][] => [
  ["On stage", values.start && `${values.start} to ${values.end}`],
  ["Sets", values.sets && `${values.sets} × ${values.minutesPerSet} min`],
  ["Requests", values.requests],
];
