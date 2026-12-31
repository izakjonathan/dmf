"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  actsOf, addDays, bestActs, byGenre, byMonth, byWeekday, change, findings, monthsBack, periods, split, totals, weekdays, weeksAhead,
  type Ahead, type Day, type Finding, type Group, type Period,
} from "@/lib/insights";
import { money, today } from "@/lib/model";
import type { DashboardNight } from "@/lib/night-result";
import { chevron, StatusMark } from "./CalmBookings";
import { Amount } from "./CalmMotion";
import { useResults } from "./NightResult";
import { RowFold } from "./RowFold";
import { dayFormat, fullDay, longDay, monthOnly, monthShort, monthYear, noon, weekdayShort } from "@/lib/day-format";

const number = (value: number) => value.toLocaleString("da-DK");
const plural = (count: number, word: string) => `${number(count)} ${word}${count === 1 ? "" : "s"}`;
/** Short enough for an axis: 12.500 kr. is “13k”. */
const short = (value: number) => Math.abs(value) >= 100_000 ? number(Math.round(value / 100_000)) + "k" : number(Math.round(value / 100));
const share = (part: number, whole: number) => `${whole > 0 ? Math.max(0, part) / whole * 100 : 0}%`;

const dayAndMonth = dayFormat({ day: "numeric", month: "long" });

type Props = {
  bookings: readonly { id: string; date: string; act: string; tentative?: boolean; cancelled?: boolean; retentionArchived?: boolean }[];
  revision: number;
  /** A computer. A phone never asks for bar sales or the result, so it does not show them either. */
  wide: boolean;
  onOpen: (id: string) => void;
  onFill: (finding: Finding) => void;
  onNew: (date?: string) => void;
};

/** One colour for each kind of money, the same on every card (taste.css). Green is what is left, red is less than nothing. */
type Money = "tickets" | "bar" | "fees" | "left" | "under";
const leftMoney = (value: number, wide: boolean): Money => !wide ? "tickets" : value < 0 ? "under" : "left";

/** What a month left after fees. On a phone, only its ticket income. */
const leftOf = (nights: readonly DashboardNight[], wide: boolean) => wide ? totals(nights).result : totals(nights).tickets;

/** The title says what the numbers show, when there are enough months to say it. */
function headline(now: DashboardNight[], start: string, period: Period, wide: boolean) {
  const months = byMonth(now, start, period).filter((month) => month.nights.length);
  const last = months.at(-1);
  if (!last) return "No shows with numbers yet";
  const name = (month: string) => monthOnly.format(noon(month + "-15"));
  const best = months.reduce((most, month) => leftOf(month.nights, wide) >= leftOf(most.nights, wide) ? month : most);
  if (months.length < 3 || leftOf(best.nights, wide) <= 0) return `${wide ? "What is left after fees" : "Money from tickets"} since ${dayAndMonth.format(noon(start))}`;
  return wide ? `${name(best.month)} ${best === last ? "is" : "was"} your best month since ${name(months[0].month)}` : `${name(best.month)} sold the most tickets since ${name(months[0].month)}`;
}

/** The venue's numbers across nights, one finding at a time with the chart that shows it. */
export default function Insights({ bookings, revision, wide, onOpen, onFill, onNew }: Props) {
  const day = today();
  const [period, setPeriod] = useState<Period>(6);
  // Far enough back to compare a year with the year before it.
  const from = monthsBack(day, 24).slice(0, 8) + "01";
  const { value, error, load } = useResults<{ nights: DashboardNight[] }>(`?from=${from}&bar=${wide ? "yes" : "no"}`, revision);
  const all = value?.nights;
  const ahead = useMemo(() => bookings.filter((booking) => booking.date >= day && !booking.cancelled && !booking.retentionArchived), [bookings, day]);
  const weeks = useMemo(() => weeksAhead(ahead, all ?? [], day), [ahead, all, day]);
  const { start, now, before } = useMemo(() => split(all ?? [], period, day), [all, period, day]);

  return (
    <section className="calm-page insights" aria-labelledby="insights-title">
      <header className="calm-head">
        <div><h1 id="insights-title">{all ? headline(now, start, period, wide) : "Dashboard"}</h1>
</div>
        <div className="desk-segments insights-period" role="group" aria-label="Period">
          {periods.map((months) => <button key={months} type="button" aria-pressed={period === months} onClick={() => setPeriod(months)}>{months} months</button>)}
        </div>
      </header>
      {error && !all ? <p className="run-none" role="alert">{error} <button type="button" className="desk-soft" onClick={() => void load()}>Try again</button></p>
        : !all ? <div role="status" aria-label="Loading the dashboard"><i className="insights-wait" /></div>
        : <Found now={now} before={before} weeks={weeks} start={start} period={period} day={day} wide={wide} onOpen={onOpen} onFill={onFill} onNew={onNew} />}
    </section>
  );
}

function Found({ now, before, weeks, start, period, day, wide, onOpen, onFill, onNew }: Pick<Props, "wide" | "onOpen" | "onFill" | "onNew"> & {
  now: DashboardNight[]; before: DashboardNight[]; weeks: Day[][]; start: string; period: Period; day: string;
}) {
  const found = findings(now, weeks), about = (id: Finding["id"]) => found.find((finding) => finding.id === id);
  const urgent = found.filter((finding) => ["missing", "pencil", "open"].includes(finding.id));
  const sums = totals(now), earlier = totals(before);
  // Two results can only be compared when both are complete.
  const comparable = !wide || !sums.missing && !sums.withoutBar && !earlier.missing && !earlier.withoutBar;
  const moved = comparable ? change(leftOf(now, wide), leftOf(before, wide), earlier.nights) : undefined;
  const whole = Math.max(sums.tickets, sums.bar, sums.fees, 1);
  const incomplete = [sums.missing > 0 && `${plural(sums.missing, "night")} missing numbers`, wide && sums.withoutBar > 0 && `${plural(sums.withoutBar, "night")} without bar sales`].filter(Boolean).join(", ");
  return <>
    {now.length > 0 && <div className="insights-top">
      <section className="insights-money light-card" data-face="blue" aria-labelledby="insights-money-title">
        <h2 id="insights-money-title">{wide ? "Result" : "Ticket income"}</h2>
        <p className="insights-total" data-money={leftMoney(leftOf(now, wide), wide)}><Amount value={leftOf(now, wide)} /></p>
        <p className="insights-moved">{moved === undefined ? `Since ${dayAndMonth.format(noon(start))}` : `${moreOrLess(moved)} the ${period} months before`}</p>
        <dl>{([...(wide ? [["Tickets", sums.tickets, "tickets"], ["Bar sales", sums.bar, "bar"]] : []), ["Musician fees", sums.fees, "fees"]] as [string, number, Money][]).map(([label, amount, kind], index) =>
          <div key={label} data-money={kind} style={{ "--part": share(amount, whole), "--turn": index } as CSSProperties}><dt>{label}</dt><dd>{money(amount)}</dd><i aria-hidden="true" /></div>)}</dl>
        <p className="insights-small">{incomplete && <b>{incomplete}. </b>}Excl. VAT{wide && ", before drinks, staff and other costs"}.</p>
      </section>
      <section className="insights-found desk-card light-card" data-face="warm" aria-labelledby="insights-found-title">
        <h2 id="insights-found-title">Worth knowing</h2>
        {urgent.length ? <ul aria-label="Worth knowing">{urgent.map((finding) => <li key={finding.id} data-finding={finding.id}>
          <StatusMark kind={finding.id === "missing" ? "problem" : finding.id === "pencil" ? "pencil" : "wait"} />
          <div className="row-what"><strong>{finding.title}</strong><small>{finding.text}</small></div>
          {finding.id === "missing" ? <button type="button" className="desk-soft" onClick={() => onFill(finding)}>Fill in</button>
            : finding.id === "open" ? <button type="button" className="desk-soft" onClick={() => document.getElementById("insights-ahead")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" })}>See dates</button>
            : finding.booking && <button type="button" className="desk-soft" onClick={() => onOpen(finding.booking!)}>Open</button>}
        </li>)}</ul> : <p className="today-none">Nothing needs your attention right now.</p>}
        <dl className="insights-facts">
          <div><dt>Shows</dt><dd><b>{number(sums.shows)}</b>{sums.nights !== sums.shows && <small> on {plural(sums.nights, "night")}</small>}</dd></div>
          <div data-money="tickets"><dt>Tickets per show</dt><dd><b>{sums.soldPerShow === undefined ? "–" : number(sums.soldPerShow)}</b></dd></div>
          <div data-money="fees"><dt>Fees per show</dt><dd><b>{sums.feePerShow === undefined ? "–" : money(sums.feePerShow * 100)}</b></dd></div>
        </dl>
      </section>
    </div>}
    {now.length > 0 && <Months key={period} nights={now} start={start} period={period} wide={wide} onOpen={onOpen} />}
    <div className="insights-cards">
    {now.length > 0 && <>
      <Weekdays nights={now} wide={wide} found={about("weekday")} />
      <Cover nights={now} />
      <Genres nights={now} found={about("genre")} />
    </>}
    <Ahead weeks={weeks} day={day} onOpen={onOpen} onNew={onNew} />
    <Best nights={now} onOpen={onOpen} />
    </div>
  </>;
}

const moreOrLess = (value: number) => value === 0 ? "The same as" : `${number(Math.abs(value))}% ${value > 0 ? "more" : "less"} than`;

/** One bar per month: what was left. The chosen month is the strong one, and its sum stands beside the bars. The nights open under it. */
function Months({ nights, start, period, wide, onOpen }: { nights: DashboardNight[]; start: string; period: Period; wide: boolean; onOpen: (id: string) => void }) {
  const months = byMonth(nights, start, period).map((month) => ({ ...month, sums: totals(month.nights) }));
  const [chosen, setChosen] = useState(() => months.findLast((month) => month.nights.length)?.month ?? months.at(-1)!.month);
  const [listed, setListed] = useState(false);
  const month = months.find((item) => item.month === chosen) ?? months.at(-1)!;
  const main = (sums: (typeof month)["sums"]) => wide ? sums.result : sums.tickets;
  const top = Math.max(1, ...months.map(({ sums }) => main(sums)));
  const list = [...month.nights].sort((a, b) => b.date.localeCompare(a.date));
  const { sums } = month, name = (value: string) => monthYear.format(noon(value + "-15"));
  return (
    <section className="insights-months desk-card light-card" data-face="dusk" aria-label="Month by month">
      <div className="month-chart">
        <h2>{wide ? "Left after fees each month" : "Ticket income each month"}</h2>
        <ol className="month-bars" data-months={period} data-money={wide ? "left" : "tickets"}>
          {months.map((item) => <li key={item.month}><button type="button" aria-pressed={item.month === month.month}
            aria-label={`${name(item.month)}: ${wide ? `${money(item.sums.result)} left` : `tickets ${money(item.sums.tickets)}`}, fees ${money(item.sums.fees)}`}
            onClick={() => setChosen(item.month)}>
            <span className="month-column" aria-hidden="true">
              <small>{item.nights.length ? number(Math.round(main(item.sums) / 100_000)) + "k" : ""}</small>
              <i style={{ height: share(main(item.sums), top) }} />
            </span>
            <span aria-hidden="true">{monthShort.format(noon(item.month + "-15"))}</span>
          </button></li>)}
        </ol>
      </div>
      <div className="month-more" aria-live="polite">
        <h2>{name(month.month)}</h2>
        <p className="month-left" data-money={leftMoney(main(sums), wide)}><b>{money(main(sums))}</b>{wide ? "left after fees" : "from tickets"}</p>
        <dl>
          {wide && <><div data-money="tickets"><dt>Tickets</dt><dd>{money(sums.tickets)}</dd></div>
            <div data-money="bar"><dt>Bar sales</dt><dd>{sums.withoutBar === sums.nights ? "–" : money(sums.bar)}</dd></div></>}
          <div data-money="fees"><dt>Musician fees</dt><dd>{wide && sums.fees > 0 ? "− " : ""}{money(sums.fees)}</dd></div>
        </dl>
        {list.length ? <button type="button" className="desk-soft" aria-expanded={listed} onClick={() => setListed(!listed)}>
          {listed ? "Hide nights" : `Show ${plural(list.length, "night")}`}{chevron("down")}</button> : <p className="today-none">No shows this month.</p>}
      </div>
      <RowFold open={listed && list.length > 0}><ul className="month-nights" aria-label={"Nights in " + name(month.month)}>{list.map((night) => <li key={night.date}>
        <button type="button" onClick={() => onOpen(night.acts[0].id)}>
          <span>{weekdayShort.format(noon(night.date))} {Number(night.date.slice(8))}</span>
          <span className="row-what"><strong>{night.acts.map((act) => act.act).join(", ")}</strong>{night.missing > 0 && <small>Not complete</small>}</span>
          <b>{wide ? night.result === undefined ? "–" : money(night.result) : money(night.tickets)}</b>
        </button>
      </li>)}</ul></RowFold>
    </section>
  );
}

/** One finding: what it says on the left, the chart that shows it on the right. */
function One({ id, face, title, text, tools, children }: { id: string; face: "blue" | "warm" | "dusk"; title: string; text?: string; tools?: ReactNode; children: ReactNode }) {
  return <section id={id} className={"insights-one desk-card light-card " + id} data-face={face} aria-labelledby={id + "-title"}>
    <div><h2 id={id + "-title"}>{title}</h2>{text && <p>{text}</p>}{tools}</div><div>{children}</div>
  </section>;
}

/** How often ticket income covered the musicians, as two plain counts of nights. */
function Cover({ nights }: { nights: DashboardNight[] }) {
  const left = nights.filter((night) => !night.missing && night.acts.some((act) => act.sold !== undefined)).map((night) => night.tickets - night.fees);
  if (left.length < 3) return null;
  const enough = left.filter((value) => value >= 0), short = left.filter((value) => value < 0);
  const usual = (values: number[]) => money(Math.round(Math.abs(values.reduce((sum, value) => sum + value, 0)) / values.length / 100) * 100);
  return <One id="insights-cover" face="blue" title={short.length ? `Tickets paid the musicians on ${enough.length} of ${left.length} nights` : "Tickets paid the musicians every night"}
    text="Ticket income compared with the musicians’ fees. Bar sales are not counted.">
    <ul className="cover-sides">
      {[{ values: enough, label: "Tickets were enough", more: "left over" }, { values: short, label: "Tickets were not enough", more: "missing" }].map(({ values, label, more }, index) =>
        <li key={label} data-money={index === 1 ? "under" : "left"} style={{ "--part": share(values.length, left.length), "--turn": index } as CSSProperties}>
          <b>{plural(values.length, "night")}</b><span>{label}</span><i aria-hidden="true" />
          {values.length > 0 && <small>On average {usual(values)} {more} per night</small>}
        </li>)}
    </ul>
  </One>;
}

const genreViews = [["sold", "Tickets per show"], ["left", "Left after fees"], ["shows", "Shows"]] as const;
const genreMoney = { sold: "tickets", left: "left", shows: undefined } as const;
function Genres({ nights, found }: { nights: DashboardNight[]; found?: Finding }) {
  const [view, setView] = useState<(typeof genreViews)[number][0]>("sold");
  const groups = byGenre(nights);
  const unnamed = actsOf(nights).filter((act) => !act.genre).length;
  const value = (group: Group) => view === "sold" ? group.sold : group[view];
  const sorted = [...groups].sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity) || b.shows - a.shows).slice(0, 7);
  const most = Math.max(1, ...sorted.map((group) => value(group) ?? 0));
  return (
    <One id="insights-genres" face="blue" title={found?.title ?? "Genres"} text={found?.text}
      tools={groups.length > 0 && <div className="insights-pick" data-money={genreMoney[view]} role="group" aria-label="Compare genres by">
          {genreViews.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
        </div>}>
      {groups.length ? <ol className="insights-bars" data-money={genreMoney[view]} style={{ "--rows": sorted.length } as CSSProperties}>
        {/* Rows keep their place in the list and slide to their new rank. */}
        {[...groups].filter((group) => sorted.includes(group)).map((group) => {
          const amount = value(group), rank = sorted.indexOf(group);
          return <li key={group.name} data-first={rank === 0 || undefined} style={{ "--rank": rank, "--part": share(amount ?? 0, most), "--turn": rank, order: rank } as CSSProperties}>
            <span><strong>{group.name}</strong><small>{plural(group.shows, "show")}</small></span>
            <i aria-hidden="true" />
            <b>{amount === undefined ? "No tickets" : view === "left" ? money(Math.round(amount / 100) * 100) : number(amount)}</b>
          </li>;
        })}
      </ol> : <p className="today-none">No genres yet. The band fills it in with their show details.</p>}
      <p className="insights-note">{[view === "left" && "Ticket income minus musician fees, on average per show.",
        groups.length > 0 && unnamed > 0 && `${plural(unnamed, "show")} without a genre ${unnamed === 1 ? "is" : "are"} left out.`].filter(Boolean).join(" ")}</p>
    </One>
  );
}

function Weekdays({ nights, wide, found }: { nights: DashboardNight[]; wide: boolean; found?: Finding }) {
  const [view, setView] = useState<"sold" | "bar">("sold");
  const days = byWeekday(nights);
  const most = Math.max(1, ...days.map((item) => item[view] ?? 0));
  const best = Math.max(1, ...days.filter((item) => item.nights >= 3).map((item) => item[view] ?? 0));
  return (
    <One id="insights-weekdays" face="warm" title={found?.title ?? "Weekdays"} text={found?.text}
      tools={wide && <div className="insights-pick" data-money={view === "bar" ? "bar" : "tickets"} role="group" aria-label="Compare weekdays by">
          <button type="button" aria-pressed={view === "sold"} onClick={() => setView("sold")}>Tickets</button>
          <button type="button" aria-pressed={view === "bar"} onClick={() => setView("bar")}>Bar</button>
        </div>}>
      <ol className="weekday-bars" data-money={view === "bar" ? "bar" : "tickets"}>
        {days.map((item, index) => {
          const amount = item[view];
          return <li key={item.name} data-best={amount === best && item.nights >= 3 || undefined} data-few={item.nights > 0 && item.nights < 3 || undefined} style={{ "--part": share(amount ?? 0, most), "--turn": index } as CSSProperties}>
            <div><b>{amount === undefined ? "" : view === "bar" ? short(amount) : number(amount)}</b><i aria-hidden="true" /></div>
            <span><abbr title={item.name}>{item.name.slice(0, 3)}</abbr><small title={plural(item.nights, "night")}>{item.nights}</small></span>
          </li>;
        })}
      </ol>
      <p className="insights-note">{view === "sold" ? "Tickets sold on an average night." : "Bar sales on an average night, kr. excl. VAT."} Under each day: how many nights.{days.some((item) => item.nights > 0 && item.nights < 3) && " Pale: too few to compare."}</p>
    </One>
  );
}

const dayStates = { booked: "Booked", pencil: "Not confirmed", open: "Usual show night, free", free: "Free", past: "Past" } as const;
/** Eight weeks as a small calendar: a booked day opens the booking, a free one starts a booking on that date. */
function Ahead({ weeks, day, onOpen, onNew }: { weeks: Day[][]; day: string; onOpen: (id: string) => void; onNew: (date: string) => void }) {
  return (
    <One id="insights-ahead" face="warm" title="Next eight weeks" text="Choose a free night to book it.">
      <div className="insights-weeks">
        <div aria-hidden="true"><span />{weekdays.map((name) => <span key={name}>{name.slice(0, 3)}</span>)}</div>
        {weeks.map((week, index) => {
          const first = week[0].date, last = addDays(first, 6);
          const month = index === 0 || first.slice(5, 7) !== weeks[index - 1][0].date.slice(5, 7) ? monthShort.format(noon(index === 0 ? first : last)) : "";
          return <div key={first}><span aria-hidden="true">{month}</span>
            {week.map(({ date, state, acts }) => state === "past" ? <i key={date} aria-hidden="true">{Number(date.slice(8))}</i>
              : <button key={date} type="button" data-state={state} data-today={date === day || undefined} style={{ "--turn": index } as CSSProperties}
                title={[longDay.format(noon(date)), acts.map((act) => act.act).join(", ") || dayStates[state]].join(": ")}
                aria-label={`${longDay.format(noon(date))}: ${acts.length ? `${acts.map((act) => act.act).join(", ")}, ${dayStates[state].toLowerCase()}` : `${dayStates[state].toLowerCase()}. New booking`}`}
                onClick={() => acts.length ? onOpen(acts[0].id) : onNew(date)}>{Number(date.slice(8))}</button>)}
          </div>;
        })}
      </div>
      <ul className="insights-key" aria-label="What the colours mean">
        {(["booked", "pencil", "open"] as const).map((state) => <li key={state}><i data-state={state} aria-hidden="true" />{dayStates[state]}</li>)}
      </ul>
    </One>
  );
}

function Best({ nights, onOpen }: { nights: DashboardNight[]; onOpen: (id: string) => void }) {
  const acts = bestActs(nights).slice(0, 5);
  return (
    <One id="insights-best" face="dusk" title="Worth booking again" text="The acts that sold the most tickets.">
      {acts.length ? <ol data-money="tickets">{acts.map((act, index) => <li key={act.id}><button type="button" className="insights-row" onClick={() => onOpen(act.id)}>
        <span className="row-date"><b>{index + 1}</b></span>
        <span className="row-what"><strong>{act.name}</strong><small>{[act.genre, act.shows > 1 ? `played ${act.shows} times` : `played ${fullDay.format(noon(act.date))}`].filter(Boolean).join(", ")}</small></span>
        <span className="insights-value"><b>{plural(act.sold!, "ticket")}</b>{act.shows > 1 && <small>per show</small>}</span>{chevron("right")}
      </button></li>)}</ol> : <p className="today-none">The acts that sell best show here once tickets are entered.</p>}
    </One>
  );
}
