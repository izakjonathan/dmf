"use client";

import { useMemo, useState, type CSSProperties } from "react";
import {
  actsOf, addDays, bestActs, byGenre, byMonth, byWeekday, change, findings, measureOf, monthsBack, periods, split, totals, weekdays, weeksAhead,
  type Ahead, type Day, type Finding, type Group, type Measure, type Period,
} from "@/lib/insights";
import { money, today } from "@/lib/model";
import type { DashboardNight } from "@/lib/night-result";
import { chevron } from "./CalmBookings";
import { Amount, Count } from "./CalmMotion";
import { useResults } from "./NightResult";

const at = (day: string) => new Date(day + "T12:00:00Z");
const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
const monthShort = format({ month: "short" }), monthLong = format({ month: "long", year: "numeric" });
const weekdayShort = format({ weekday: "short" }), dayLong = format({ weekday: "long", day: "numeric", month: "long" }), dayMonth = format({ day: "numeric", month: "short", year: "numeric" });
const number = (value: number) => value.toLocaleString("da-DK");
const plural = (count: number, word: string) => `${number(count)} ${word}${count === 1 ? "" : "s"}`;
/** Short enough for an axis: 12.500 kr. is “13k”. */
const short = (value: number, measure: Measure) => measure === "shows" ? number(value) : Math.abs(value) >= 100_000 ? number(Math.round(value / 100_000)) + "k" : number(Math.round(value / 100));
const share = (part: number, whole: number) => `${whole > 0 ? Math.max(0, part) / whole * 100 : 0}%`;

const measures: { id: Measure; label: string; wide?: boolean }[] = [
  { id: "result", label: "Result", wide: true }, { id: "tickets", label: "Tickets" }, { id: "bar", label: "Bar", wide: true },
  { id: "fees", label: "Fees" }, { id: "shows", label: "Shows" },
];

/** On a phone the dashboard is three short pages instead of one long one. */
const parts = { overview: "Overview", sells: "What sells", dates: "Dates" } as const;
type Part = keyof typeof parts;

type Props = {
  bookings: readonly { id: string; date: string; act: string; tentative?: boolean; cancelled?: boolean; retentionArchived?: boolean }[];
  revision: number;
  /** A computer. A phone never asks for bar sales or the result, so it does not show them either. */
  wide: boolean;
  onOpen: (id: string) => void;
  onFill: (finding: Finding) => void;
  onNew: (date?: string) => void;
};

/** The venue's numbers across nights: what came in, what sells, and which nights ahead are still free. */
export default function Insights({ bookings, revision, wide, onOpen, onFill, onNew }: Props) {
  const day = today();
  const [period, setPeriod] = useState<Period>(6);
  const [part, setPart] = useState<Part>("overview");
  // Far enough back to compare a year with the year before it.
  const from = monthsBack(day, 24).slice(0, 8) + "01";
  const { value, error, load } = useResults<{ nights: DashboardNight[] }>(`?from=${from}&bar=${wide ? "yes" : "no"}`, revision);
  const all = value?.nights;
  const ahead = useMemo(() => bookings.filter((booking) => booking.date >= day && !booking.cancelled && !booking.retentionArchived), [bookings, day]);
  // The bars grow once. After the first change of period they only move to their new value.
  const [settled, setSettled] = useState(false);
  const weeks = useMemo(() => weeksAhead(ahead, all ?? [], day), [ahead, all, day]);
  const choose = (months: Period) => { setSettled(true); setPeriod(months); };

  return (
    <section className="calm-page insights" aria-labelledby="insights-title" data-settled={settled || undefined}>
      <header className="calm-head">
        <h1 id="insights-title">Dashboard</h1>
        {wide ? <div className="desk-segments insights-period" role="group" aria-label="Period">
          {periods.map((months) => <button key={months} type="button" aria-pressed={period === months} onClick={() => choose(months)}>{months} months</button>)}
        </div> : part !== "dates" && <select className="insights-period" aria-label="Period" value={period} onChange={(event) => choose(Number(event.target.value) as Period)}>
          {periods.map((months) => <option key={months} value={months}>{months} months</option>)}
        </select>}
      </header>
      {!wide && <div className="desk-segments insights-parts" role="group" aria-label="Part of the dashboard">
        {(Object.keys(parts) as Part[]).map((id) => <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>{parts[id]}</button>)}
      </div>}
      {error && !all ? <p className="run-none desk-card" role="alert">{error} <button type="button" className="desk-soft" onClick={() => void load()}>Try again</button></p>
        : !all ? <div className="insights-grid" role="status" aria-label="Loading the dashboard"><i className="insights-wait" /><i className="insights-wait" /><i className="insights-wait" /><i className="insights-wait" /></div>
        : <Period part={wide ? undefined : part} onDates={() => setPart("dates")} all={all} weeks={weeks} period={period} day={day} wide={wide} onOpen={onOpen} onFill={onFill} onNew={onNew} />}
    </section>
  );
}

function Period({ part, onDates, all, weeks, period, day, wide, onOpen, onFill, onNew }: Pick<Props, "wide" | "onOpen" | "onFill" | "onNew"> & {
  /** The part a phone shows. A computer shows them all. */
  part?: Part; onDates: () => void;
  all: DashboardNight[]; weeks: Day[][]; period: Period; day: string;
}) {
  const has = (id: Part) => !part || part === id;
  const { start, now, before } = useMemo(() => split(all, period, day), [all, period, day]);
  const sums = totals(now), earlier = totals(before);
  const found = findings(now, weeks);
  const whole = Math.max(sums.tickets, sums.bar, sums.fees, 1);
  // Two results can only be compared when both are complete.
  const comparable = !sums.missing && !sums.withoutBar && !earlier.missing && !earlier.withoutBar;
  const main = wide ? sums.result : sums.tickets;
  const moved = wide ? comparable ? change(sums.result, earlier.result, earlier.nights) : undefined : change(sums.tickets, earlier.tickets, earlier.nights);
  const incomplete = [sums.missing > 0 && `${plural(sums.missing, "night")} missing numbers`, wide && sums.withoutBar > 0 && `${plural(sums.withoutBar, "night")} without bar sales`].filter(Boolean).join(", ");

  return (
    <div className="insights-grid" key={part}>
      {has("overview") && <><section className="insights-money" aria-labelledby="insights-money-title">
        <h2 id="insights-money-title">{wide ? "Result" : "Ticket income"}</h2>
        <p className="insights-total"><Amount value={main} /></p>
        <p className="insights-moved">{moved === undefined ? `Since ${format({ day: "numeric", month: "long" }).format(at(start))}` : <Change value={moved} period={period} />}</p>
        <dl>
          {([["Tickets", sums.tickets], ...(wide ? [["Bar sales", sums.bar]] : []), ["Musician fees", sums.fees]] as [string, number][]).map(([label, amount], index) =>
            <div key={label} style={{ "--part": share(amount, whole), "--turn": index } as CSSProperties}>
              <dt>{label}</dt><dd>{money(amount)}</dd><i aria-hidden="true" />
            </div>)}
        </dl>
        <p className="insights-small">{incomplete && <b>{incomplete}. </b>}Excl. VAT{wide && ", before drinks, staff and other costs"}.</p>
      </section>

      <section className="insights-found desk-card" aria-labelledby="insights-found-title">
        <h2 id="insights-found-title">Worth knowing</h2>
        {found.length ? <ul>{found.slice(0, 4).map((finding) => <li key={finding.id} data-kind={finding.id === "missing" ? "problem" : undefined}>
          <div className="row-what"><strong>{finding.title}</strong><small>{finding.text}</small></div>
          {finding.id === "missing" ? <button type="button" className="desk-soft" onClick={() => onFill(finding)}>Fill in</button>
            : finding.id === "open" ? <button type="button" className="desk-soft" onClick={() => part ? onDates() : document.getElementById("insights-ahead")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" })}>See dates</button>
            : finding.id === "pencil" && finding.booking ? <button type="button" className="desk-soft" onClick={() => onOpen(finding.booking!)}>Open</button> : null}
        </li>)}</ul> : <p className="today-none">Nothing stands out yet. It takes a few shows with tickets entered.</p>}
        <dl className="insights-facts">
          <div><dt>Shows</dt><dd><b><Count value={sums.shows} /></b><small>on {plural(sums.nights, "night")}</small></dd></div>
          <div><dt>Tickets per show</dt><dd><b>{sums.soldPerShow === undefined ? "–" : <Count value={sums.soldPerShow} />}</b>
            <Small now={sums.soldPerShow} before={earlier.soldPerShow} nights={earlier.nights} /></dd></div>
          <div><dt>Fees per show</dt><dd><b>{sums.feePerShow === undefined ? "–" : <Amount value={sums.feePerShow * 100} />}</b>
            <Small now={sums.feePerShow} before={earlier.feePerShow} nights={earlier.nights} /></dd></div>
        </dl>
      </section></>}

      {now.length > 0 && <>
        {has("overview") && <Months key={period} nights={now} start={start} period={period} wide={wide} onOpen={onOpen} />}
        {has("sells") && <><Genres nights={now} /><Weekdays nights={now} wide={wide} /></>}
      </>}
      {has("dates") && <Ahead weeks={weeks} day={day} onOpen={onOpen} onNew={onNew} />}
      {has("sells") && <Best nights={now} onOpen={onOpen} />}
    </div>
  );
}

const moreOrLess = (value: number) => value === 0 ? "Same as" : `${number(Math.abs(value))}% ${value > 0 ? "more" : "less"} than`;
function Change({ value, period }: { value: number; period: Period }) {
  return <>{moreOrLess(value)} the {period} months before</>;
}
function Small({ now, before, nights }: { now?: number; before?: number; nights: number }) {
  const moved = change(now, before, nights);
  return moved === undefined ? null : <small>{moreOrLess(moved)} before</small>;
}

/** One bar per month for one thing at a time. Choosing a month lists its nights. */
function Months({ nights, start, period, wide, onOpen }: { nights: DashboardNight[]; start: string; period: Period; wide: boolean; onOpen: (id: string) => void }) {
  const shown = measures.filter((item) => wide || !item.wide);
  const [measure, setMeasure] = useState<Measure>(shown[0].id);
  const months = byMonth(nights, start, period).map((month) => ({ ...month, value: month.nights.reduce((sum, night) => sum + measureOf(night, measure), 0) }));
  const [chosen, setChosen] = useState(() => months.findLast((month) => month.nights.length)?.month ?? months.at(-1)!.month);
  const [more, setMore] = useState(false);
  const month = months.find((item) => item.month === chosen) ?? months.at(-1)!;
  const step = niceStep(Math.max(...months.map((item) => item.value), 0) - Math.min(...months.map((item) => item.value), 0), measure);
  const top = Math.max(step, Math.ceil(Math.max(...months.map((item) => item.value)) / step) * step);
  const bottom = Math.min(0, Math.floor(Math.min(...months.map((item) => item.value)) / step) * step);
  const place = (value: number) => (value - bottom) / (top - bottom) * 100;
  const lines = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, index) => bottom + index * step);
  const say = (value: number) => measure === "shows" ? plural(value, "show") : money(value);
  const list = [...month.nights].sort((a, b) => measureOf(b, measure) - measureOf(a, measure) || b.date.localeCompare(a.date));
  const label = shown.find((item) => item.id === measure)!.label;

  return (
    <section className="insights-months desk-card" aria-labelledby="insights-months-title">
      <div className="insights-chart">
        <header>
          <h2 id="insights-months-title">Month by month</h2>
          <div className="insights-pick" role="group" aria-label="Show">
            {shown.map((item) => <button key={item.id} type="button" aria-pressed={measure === item.id} onClick={() => setMeasure(item.id)}>{item.label}</button>)}
          </div>
        </header>
        <div className="insights-plot" data-months={period}>
          {lines.map((line) => <span key={line} className="insights-line" data-zero={line === 0 || undefined} style={{ bottom: `${place(line)}%` }} aria-hidden="true"><small>{short(line, measure)}</small></span>)}
          <ol>
            {months.map((item, index) => {
              const low = place(Math.min(0, item.value)), high = place(Math.max(0, item.value));
              return <li key={item.month}>
                <button type="button" aria-pressed={item.month === month.month} aria-label={`${monthLong.format(at(item.month + "-15"))}: ${label.toLowerCase()} ${say(item.value)}`}
                  onClick={() => { setChosen(item.month); setMore(false); }}
                  style={{ "--low": `${low}%`, "--size": `${high - low}%`, "--high": `${high}%`, "--turn": index } as CSSProperties}>
                  <i data-below={item.value < 0 || undefined} /><b aria-hidden="true">{say(item.value)}</b>
                  <span aria-hidden="true">{monthShort.format(at(item.month + "-15"))}</span>
                </button>
              </li>;
            })}
          </ol>
        </div>
      </div>
      <div className="insights-nights" aria-live="polite">
        <h3>{monthLong.format(at(month.month + "-15"))}</h3>
        {list.length ? <ul key={month.month}>{(more ? list : list.slice(0, 4)).map((night) => <li key={night.date}><button type="button" className="insights-row" onClick={() => onOpen(night.acts[0].id)}>
          <span className="row-date"><b>{Number(night.date.slice(8))}</b><small>{weekdayShort.format(at(night.date))}</small></span>
          <span className="row-what"><strong>{night.acts.map((act) => act.act).join(", ")}</strong>{(night.missing > 0 || (measure === "bar" && night.bar === null)) && <small>{night.missing > 0 ? "Not complete" : "Not entered"}</small>}</span>
          <b className="insights-value">{measure === "bar" && night.bar === null ? "–" : say(measureOf(night, measure))}</b>
        </button></li>)}</ul> : <p className="today-none">No shows this month.</p>}
        {list.length > 4 && <button type="button" className="desk-soft" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${list.length}`}</button>}
      </div>
    </section>
  );
}

/** A round distance between the lines, so there are two to four of them. */
function niceStep(span: number, measure: Measure) {
  const unit = measure === "shows" ? 1 : 100;
  const rough = Math.max(span / unit / 3, 1), size = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5, 10].find((step) => step * size >= rough) ?? 10) * size * unit;
}

const genreViews = [["sold", "Tickets per show"], ["left", "Left after fees"], ["shows", "Shows"]] as const;
function Genres({ nights }: { nights: DashboardNight[] }) {
  const [view, setView] = useState<(typeof genreViews)[number][0]>("sold");
  const groups = byGenre(nights);
  const unnamed = actsOf(nights).filter((act) => !act.genre).length;
  const value = (group: Group) => view === "sold" ? group.sold : group[view];
  const sorted = [...groups].sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity) || b.shows - a.shows).slice(0, 7);
  const most = Math.max(1, ...sorted.map((group) => value(group) ?? 0));
  return (
    <section className="insights-genres desk-card" aria-labelledby="insights-genres-title">
      <header>
        <h2 id="insights-genres-title">Genres</h2>
        {groups.length > 0 && <div className="insights-pick" role="group" aria-label="Compare genres by">
          {genreViews.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
        </div>}
      </header>
      {groups.length ? <ol className="insights-bars" style={{ "--rows": sorted.length } as CSSProperties}>
        {/* Rows keep their place in the list and slide to their new rank. */}
        {[...groups].filter((group) => sorted.includes(group)).map((group) => {
          const amount = value(group), rank = sorted.indexOf(group);
          return <li key={group.name} style={{ "--rank": rank, "--part": share(amount ?? 0, most), "--turn": rank, order: rank } as CSSProperties}>
            <span><strong>{group.name}</strong><small>{plural(group.shows, "show")}</small></span>
            <i aria-hidden="true" />
            <b>{amount === undefined ? "No tickets" : view === "left" ? money(Math.round(amount / 100) * 100) : number(amount)}</b>
          </li>;
        })}
      </ol> : <p className="today-none">No genres yet. The band fills it in with their show details.</p>}
      <p className="insights-note">{[view === "left" && "Ticket income minus musician fees, on average per show.",
        groups.length > 0 && unnamed > 0 && `${plural(unnamed, "show")} without a genre ${unnamed === 1 ? "is" : "are"} left out.`].filter(Boolean).join(" ")}</p>
    </section>
  );
}

function Weekdays({ nights, wide }: { nights: DashboardNight[]; wide: boolean }) {
  const [view, setView] = useState<"sold" | "bar">("sold");
  const days = byWeekday(nights);
  const most = Math.max(1, ...days.map((item) => item[view] ?? 0));
  return (
    <section className="insights-weekdays desk-card" aria-labelledby="insights-weekdays-title">
      <header>
        <h2 id="insights-weekdays-title">Weekdays</h2>
        {wide && <div className="insights-pick" role="group" aria-label="Compare weekdays by">
          <button type="button" aria-pressed={view === "sold"} onClick={() => setView("sold")}>Tickets</button>
          <button type="button" aria-pressed={view === "bar"} onClick={() => setView("bar")}>Bar</button>
        </div>}
      </header>
      <ol>
        {days.map((item, index) => {
          const amount = item[view];
          return <li key={item.name} data-best={amount === most && item.nights >= 3 || undefined} style={{ "--part": share(amount ?? 0, most), "--turn": index } as CSSProperties}>
            <div><b>{amount === undefined ? "" : view === "bar" ? short(amount, "bar") : number(amount)}</b><i aria-hidden="true" /></div>
            <span><abbr title={item.name}>{item.name.slice(0, 3)}</abbr><small title={plural(item.nights, "night")}>{item.nights}</small></span>
          </li>;
        })}
      </ol>
      <p className="insights-note">{view === "sold" ? "Tickets sold on an average night." : "Bar sales on an average night, kr. excl. VAT."} Under each day: how many nights.</p>
    </section>
  );
}

const dayStates = { booked: "Booked", pencil: "Not confirmed", open: "Usual show night, free", free: "Free", past: "Past" } as const;
/** Eight weeks as a small calendar: a booked day opens the booking, a free one starts a booking on that date. */
function Ahead({ weeks, day, onOpen, onNew }: { weeks: Day[][]; day: string; onOpen: (id: string) => void; onNew: (date: string) => void }) {
  return (
    <section id="insights-ahead" className="insights-ahead desk-card" aria-labelledby="insights-ahead-title">
      <header><h2 id="insights-ahead-title">Next eight weeks</h2></header>
      <div className="insights-weeks">
        <div aria-hidden="true"><span />{weekdays.map((name) => <span key={name}>{name.slice(0, 3)}</span>)}</div>
        {weeks.map((week, index) => {
          const first = week[0].date, last = addDays(first, 6);
          const month = index === 0 || first.slice(5, 7) !== weeks[index - 1][0].date.slice(5, 7) ? monthShort.format(at(index === 0 ? first : last)) : "";
          return <div key={first}><span aria-hidden="true">{month}</span>
            {week.map(({ date, state, acts }) => state === "past" ? <i key={date} aria-hidden="true">{Number(date.slice(8))}</i>
              : <button key={date} type="button" data-state={state} data-today={date === day || undefined} style={{ "--turn": index } as CSSProperties}
                title={[dayLong.format(at(date)), acts.map((act) => act.act).join(", ") || dayStates[state]].join(": ")}
                aria-label={`${dayLong.format(at(date))}: ${acts.length ? `${acts.map((act) => act.act).join(", ")}, ${dayStates[state].toLowerCase()}` : `${dayStates[state].toLowerCase()}. New booking`}`}
                onClick={() => acts.length ? onOpen(acts[0].id) : onNew(date)}>{Number(date.slice(8))}</button>)}
          </div>;
        })}
      </div>
      <ul className="insights-key" aria-label="What the colours mean">
        {(["booked", "pencil", "open"] as const).map((state) => <li key={state}><i data-state={state} aria-hidden="true" />{dayStates[state]}</li>)}
      </ul>
    </section>
  );
}

function Best({ nights, onOpen }: { nights: DashboardNight[]; onOpen: (id: string) => void }) {
  const acts = bestActs(nights).slice(0, 5);
  return (
    <section className="insights-best desk-card" aria-labelledby="insights-best-title">
      <header><h2 id="insights-best-title">Worth booking again</h2></header>
      {acts.length ? <ol>{acts.map((act, index) => <li key={act.id}><button type="button" className="insights-row" onClick={() => onOpen(act.id)}>
        <span className="row-date"><b>{index + 1}</b></span>
        <span className="row-what"><strong>{act.name}</strong><small>{[act.genre, act.shows > 1 ? `played ${act.shows} times` : `played ${dayMonth.format(at(act.date))}`].filter(Boolean).join(", ")}</small></span>
        <span className="insights-value"><b>{plural(act.sold!, "ticket")}</b>{act.shows > 1 && <small>per show</small>}</span>{chevron("right")}
      </button></li>)}</ol> : <p className="today-none">The acts that sell best show here once tickets are entered.</p>}
    </section>
  );
}
