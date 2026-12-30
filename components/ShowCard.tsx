import type { MouseEvent, ReactNode } from "react";
import { stepNames, type StepState } from "@/lib/booking-steps";
import { bandPicture } from "@/lib/band-gradient";
import { BandPicture } from "./BandPicture";
import { initials } from "./ControlForms";
import { StatusMark } from "./ShowRow";
import type { CalmStatus } from "./CalmBookings";
import { StageGlass } from "./StageGlass";

/*
 * The parts of a card about one show or one person. The booking, the contract, the payment and the musician are all made of these,
 * so the same thing looks the same in every window: the picture, the steps, a person, and one line per fact.
 */

const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
export const isDay = (value?: string): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
/** "Friday 1 January" */
export const dayInWords = (value: string) => longDate.format(new Date(value + "T12:00:00Z"));

const Arrow = () => <svg className="fact-arrow" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>;

/** The band's picture with its name, the date and the hours. `tools` stand in the corner, beside the window's close button. */
export function ShowHead({ id, booking, times, tools }: {
  id: string;
  booking: { id: string; act: string; date: string } & NonNullable<Parameters<typeof BandPicture>[0]["booking"]>;
  times?: { start?: string; end?: string };
  tools?: ReactNode;
}) {
  return <header className="today-stage dash-stage">
    <BandPicture booking={booking} />
    <div className="dash-top">{tools}</div>
    <StageGlass picture={bandPicture(booking)} className="stage-panel"><div>
      <h2 id={id}>{booking.act}</h2>
      <p>{isDay(booking.date) ? dayInWords(booking.date) : "Date to be agreed"}
        {times?.start && <>, {times.start}{times.end && times.end !== times.start && ` to ${times.end}`}</>}</p>
    </div></StageGlass>
  </header>;
}

const stateNames = { done: "Done", current: "Now", todo: "To do", missing: "Not finished", off: "Cancelled" } as const;

/** The four steps as one thin bar. What each step has reached is read out, and shown where it matters: on the musicians below. */
export function StepBar({ states, values, problem }: { states: readonly StepState[]; values?: readonly string[]; problem?: boolean }) {
  return <ol className="step-bar" aria-label="Booking at a glance" data-tone={problem ? "problem" : undefined}>
    {stepNames.map((name, index) => <li key={name} data-state={states[index]}>
      <span className="sr-only">{stateNames[states[index]]}: </span>{name}{values && <span className="sr-only">, {values[index]}</span>}
    </li>)}
  </ol>;
}

/** A status that is not a button: a mark and a few words, never a filled box. */
export function PlainStatus({ kind, children }: { kind: CalmStatus; children: ReactNode }) {
  return <span className="plain-status" data-kind={kind}><StatusMark kind={kind} />{children}</span>;
}

/** One person: who, what they get, and the one thing worth knowing now. With `children` the row opens to show more about them. */
export function PersonRow({ name, about, status, open, onPress, says, children }: {
  name: string;
  about?: ReactNode;
  status?: { kind: CalmStatus; text: string };
  open?: boolean;
  onPress?: () => void;
  /** What pressing it does, when it does not open in place. */
  says?: string;
  children?: ReactNode;
}) {
  const row = <>
    <span className="person-initials" aria-hidden="true">{initials(name)}</span>
    <span className="row-what"><strong>{name}</strong>{about && <small>{about}</small>}</span>
    {status && <PlainStatus kind={status.kind}>{status.text}</PlainStatus>}
  </>;
  return <li className="person-row" data-open={open || undefined}>
    {onPress ? <button type="button" aria-expanded={children ? Boolean(open) : undefined} onClick={onPress}>{row}{says && <span className="sr-only">. {says}</span>}<Arrow /></button> : <div>{row}</div>}
    {open && children}
  </li>;
}

/** One fact on one line: what it is, its value, and an arrow when it leads somewhere. */
export function FactRow({ label, value, href, onClick, says, disabled }: {
  label: string;
  value?: ReactNode;
  href?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** What pressing it does, for someone who hears the page. */
  says?: string;
  disabled?: boolean;
}) {
  const row = <><span>{label}</span>{value ? <small>{value}</small> : null}{says && <span className="sr-only">. {says}</span>}</>;
  return <li className="fact-row">{href ? <a href={href}>{row}<Arrow /></a>
    : onClick ? <button type="button" disabled={disabled} onClick={onClick}>{row}<Arrow /></button> : <div>{row}</div>}</li>;
}
