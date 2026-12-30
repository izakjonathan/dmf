import type { CSSProperties, ReactNode } from "react";
import { monthOnly, monthShort, noon } from "@/lib/day-format";
import { monthsBack } from "@/lib/insights";

/** Small line drawings for the round marks on the number cards. */
const icons = {
  wallet: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18m-13 5h3" /></>,
  ticket: <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4Zm10 0v2m0 2v2m0 2v2" />,
  bar: <path d="M5 5h14l-7 8Zm7 8v6m-4 0h8" />,
  people: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" /></>,
  stage: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6" /></>,
  chart: <path d="M4 4v15a1 1 0 0 0 1 1h16M9 16v-4m5 4V8m5 8V5" />,
  note: <><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
  star: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9-5.3-2.9-5.3 2.9 1.1-5.9L3.500 9.700l5.900-.8Z" />,
  light: <path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.500 10.900c.7.5 1 1.100 1 1.900h5c0-.8.3-1.400 1-1.900A6 6 0 0 0 12 3Z" />,
  days: <path d="M4 20V10m5 10V6m5 14v-8m5 8V4" />,
  paid: <path d="m5 12.5 4.5 4.5L19 7.5" />,
} satisfies Record<string, ReactNode>;
export type NumberIcon = keyof typeof icons;

const draw = (inside: ReactNode) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{inside}</svg>;
export const NumberRing = ({ icon }: { icon: NumberIcon }) => <span className="number-ring">{draw(icons[icon])}</span>;
/** The white round arrow. Only on a card that leads somewhere. */
export const NumberArrow = () => <span className="number-arrow">{draw(<path d="M7 17 17 7M9 7h8v8" />)}</span>;

export type MonthValue = { month: string; value: number };
/** The latest months up to this one, with what `of` says about each. */
export const lastMonths = (day: string, count: number, of: (month: string) => number): MonthValue[] =>
  Array.from({ length: count }, (_, index) => { const month = monthsBack(day, count - 1 - index).slice(0, 7); return { month, value: of(month) }; });

/** One circle a month on a line: the larger the circle, the more. The best month is white. A month below 0 is a ring. */
export function MonthDots({ months }: { months: MonthValue[] }) {
  const most = Math.max(...months.map(({ value }) => value));
  if (most <= 0) return null;
  return <span className="number-dots" data-many={months.length > 6 || undefined} aria-hidden="true">{months.map(({ month, value }) =>
    // The area shows the amount, so the width is its square root.
    <span key={month}><i data-best={value === most || undefined} data-under={value < 0 || undefined} style={{ "--part": Math.sqrt(Math.max(0, value) / most) } as CSSProperties} />
      <small>{monthShort.format(noon(month + "-15")).slice(0, 3)}</small></span>)}</span>;
}

/** The same months as thin bars, a line or stacked dots. Always from 0, and the highest is white. */
export function MonthMark({ months, as }: { months: MonthValue[]; as: "bars" | "line" | "dots" }) {
  const values = months.map(({ value }) => Math.max(0, value)), most = Math.max(...values);
  if (most <= 0) return null;
  const gap = 100 / values.length, x = (index: number) => gap * (index + 0.5), y = (value: number) => 36 - value / most * 30;
  const rows = Math.min(4, most);
  return <svg className="number-mark" aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="xMinYMid" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    {as === "bars" && <><path d="M0 38h100" strokeWidth="1" opacity="0.45" />{values.map((value, index) => value > 0 && <path key={index} d={`M${x(index)} 36V${y(value)}`} strokeWidth="3" opacity={value === most ? 1 : 0.6} />)}</>}
    {as === "line" && <><path d={"M" + values.map((value, index) => `${x(index)} ${y(value)}`).join("L")} strokeWidth="1.5" opacity="0.6" />
      {values.map((value, index) => (value === most || index === values.length - 1) && <circle key={index} cx={x(index)} cy={y(value)} r="2.6" fill="currentColor" stroke="none" />)}</>}
    {as === "dots" && values.flatMap((value, index) => Array.from({ length: rows }, (_, row) => {
      const on = row < Math.round(value / most * rows);
      return <circle key={`${index}-${row}`} cx={x(index)} cy={35 - row * 9} r="2.6" fill={on ? "currentColor" : "none"} strokeWidth="0.8" stroke={on ? "none" : "currentColor"} opacity={on ? 1 : 0.5} />;
    }))}
  </svg>;
}

/** What stands on a small number card: a round mark and a name, then the number with its months beside it. */
export function NumberFace({ icon, label, value, note, mark }: { icon: NumberIcon; label: string; value: ReactNode; note?: string; mark?: ReactNode }) {
  return <>
    <span className="number-name"><NumberRing icon={icon} /><span>{label}</span></span>
    <span className="number-foot"><span><b>{value}</b>{note && <small>{note}</small>}</span>{mark}</span>
  </>;
}

/** What was paid out this month, beside the five months before it. */
export const paidLabel = (day: string) => `Paid in ${monthOnly.format(noon(day))}`;
