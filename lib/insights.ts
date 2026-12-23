import type { DashboardNight } from "./night-result.ts";

/**
 * What the dashboard says about the nights that have been and the weeks ahead. Everything here is worked out from the
 * nights in lib/night-result.ts, in the browser, so changing the period is instant. A number nobody entered is left
 * out of an average, never counted as 0, and a comparison is only made when there is enough behind it.
 */

export const periods = [3, 6, 12] as const;
export type Period = (typeof periods)[number];

const at = (day: string) => new Date(day + "T12:00:00Z");
const iso = (day: Date) => day.toISOString().slice(0, 10);
export const addDays = (day: string, count: number) => iso(new Date(at(day).getTime() + count * 86_400_000));
/** The same day some months earlier, or the last day of that month when it is shorter. */
export function monthsBack(day: string, count: number) {
  const first = at(day.slice(0, 7) + "-01");
  first.setUTCMonth(first.getUTCMonth() - count);
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0, 12)).getUTCDate();
  return iso(first).slice(0, 8) + String(Math.min(Number(day.slice(8)), last)).padStart(2, "0");
}
/** Monday is 0. */
export const weekdayOf = (day: string) => (at(day).getUTCDay() + 6) % 7;
export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Fewer shows than this say little, so nothing is concluded from them. */
const enough = 3;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => values.length ? Math.round(sum(values) / values.length) : undefined;

export type Act = DashboardNight["acts"][number] & { date: string };
export const actsOf = (nights: readonly DashboardNight[]): Act[] => nights.flatMap((night) => night.acts.map((act) => ({ ...act, date: night.date })));
const soldBy = (acts: readonly Act[]) => acts.flatMap((act) => act.sold === undefined ? [] : [act.sold]);

/** The chosen period: whole calendar months up to now, and the same stretch just before it to compare with. */
export function split(nights: readonly DashboardNight[], period: Period, today: string) {
  const start = monthsBack(today, period - 1).slice(0, 8) + "01";
  const before = monthsBack(start, period), until = monthsBack(today, period);
  return { start, now: nights.filter((night) => night.date >= start), before: nights.filter((night) => night.date >= before && night.date < until) };
}

export function totals(nights: readonly DashboardNight[]) {
  const acts = actsOf(nights);
  return {
    nights: nights.length, shows: acts.length,
    tickets: sum(nights.map((night) => night.tickets)), fees: sum(nights.map((night) => night.fees)),
    bar: sum(nights.map((night) => night.bar ?? 0)), result: sum(nights.map((night) => night.result ?? 0)),
    withoutBar: nights.filter((night) => night.bar === null).length, missing: nights.filter((night) => night.missing).length,
    soldPerShow: average(soldBy(acts)), /** In whole kroner. */
    feePerShow: average(acts.filter((act) => act.fees > 0).map((act) => act.fees / 100)),
  };
}

/** How much more or less than before, in whole percent. Nothing when there is too little to compare with. */
export function change(now: number | undefined, before: number | undefined, nightsBefore: number) {
  if (now === undefined || !before || before < 0 || nightsBefore < enough) return undefined;
  return Math.round((now - before) / before * 100);
}

export type Measure = "result" | "tickets" | "bar" | "fees" | "shows";
export const measureOf = (night: DashboardNight, measure: Measure) => measure === "shows" ? night.acts.length : night[measure] ?? 0;

/** Every month of the period, also the ones without a show. */
export function byMonth(nights: readonly DashboardNight[], start: string, period: Period) {
  return Array.from({ length: period }, (_, index) => {
    const month = monthsBack(start, -index).slice(0, 7);
    return { month, nights: nights.filter((night) => night.date.startsWith(month)) };
  });
}

/** The first genre someone wrote, so “jazz, soul” counts as Jazz. */
export function genreName(text: string) {
  const first = text.split(/[,/;]/)[0].trim();
  return first && first[0].toLocaleUpperCase("en") + first.slice(1);
}

export type Group = { name: string; shows: number; sold?: number; soldShows: number; left: number };
const summarise = (name: string, acts: readonly Act[]): Group =>
  ({ name, shows: acts.length, sold: average(soldBy(acts)), soldShows: soldBy(acts).length, left: Math.round(sum(acts.map((act) => act.tickets - act.fees)) / acts.length) });
function grouped(acts: readonly Act[], key: (act: Act) => string) {
  const groups = new Map<string, Act[]>();
  for (const act of acts) {
    const id = key(act).toLocaleLowerCase("en");
    if (id) groups.set(id, [...groups.get(id) ?? [], act]);
  }
  return [...groups.values()];
}
export const byGenre = (nights: readonly DashboardNight[]) =>
  grouped(actsOf(nights), (act) => genreName(act.genre)).map((acts) => summarise(genreName(acts[0].genre), acts));

/** Tickets and bar sales on an average night, Monday first. */
export const byWeekday = (nights: readonly DashboardNight[]) => weekdays.map((name, index) => {
  const same = nights.filter((night) => weekdayOf(night.date) === index);
  const sold = same.flatMap((night) => { const known = soldBy(actsOf([night])); return known.length ? [sum(known)] : []; });
  const bar = same.flatMap((night) => typeof night.bar === "number" ? [night.bar] : []);
  return { name, nights: same.length, sold: average(sold), soldNights: sold.length, bar: average(bar) };
});

/** Acts that sold best, with their latest booking. */
export const bestActs = (nights: readonly DashboardNight[]) => grouped(actsOf(nights), (act) => act.act.trim())
  .map((acts) => { const last = acts.at(-1)!; return { ...summarise(last.act, acts), id: last.id, date: last.date, genre: genreName(last.genre) }; })
  .filter((act) => act.sold !== undefined).sort((a, b) => b.sold! - a.sold! || b.left - a.left);

export type Ahead = { id: string; date: string; act: string; tentative?: boolean };
export type Day = { date: string; state: "past" | "booked" | "pencil" | "open" | "free"; acts: Ahead[] };

/** The coming weeks, day by day. A day is “open” when it has no show but the venue usually plays that weekday. */
export function weeksAhead(ahead: readonly Ahead[], nights: readonly DashboardNight[], today: string, weeks = 8): Day[][] {
  const recent = nights.filter((night) => night.date >= monthsBack(today, 6));
  const usual = byWeekday(recent).map(({ nights: played }) => played >= Math.max(enough, recent.length * 0.15));
  const monday = addDays(today, -weekdayOf(today));
  return Array.from({ length: weeks }, (_, week) => weekdays.map((_name, index) => {
    const date = addDays(monday, week * 7 + index);
    const acts = ahead.filter((act) => act.date === date);
    const state = date < today ? "past" : acts.some((act) => !act.tentative) ? "booked" : acts.length ? "pencil" : usual[index] ? "open" : "free";
    return { date, state, acts };
  }));
}

export type Finding = { id: "missing" | "weekday" | "genre" | "open" | "fees" | "pencil"; title: string; text: string; month?: string; booking?: string };

/** The few things worth acting on, most urgent first. */
export function findings(nights: readonly DashboardNight[], weeks: Day[][]): Finding[] {
  const found: Finding[] = [];
  const days = weeks.flat(), plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const unfinished = nights.filter((night) => night.missing);
  if (unfinished.length) {
    const night = unfinished.at(-1)!;
    found.push({ id: "missing", title: `${plural(unfinished.length, "night")} ${unfinished.length === 1 ? "is" : "are"} missing numbers`,
      text: "Fill in tickets and who played, and the totals here become right.", month: night.date.slice(0, 7), booking: night.acts.find((act) => act.missing)?.id });
  }
  const open = days.filter((day) => day.state === "open");
  if (open.length) found.push({ id: "open", title: `${plural(open.length, "usual show night")} without a booking`, text: "In the next eight weeks, on the weekdays you normally play." });
  const pencil = days.filter((day) => day.state === "pencil");
  if (pencil.length) found.push({ id: "pencil", title: `${plural(pencil.length, "night")} not confirmed yet`, text: "The band has not been emailed.",
    booking: pencil[0].acts[0].id });

  /** The best of a set, when it is clearly ahead of all the others together. */
  const leader = <T extends { sold?: number }>(all: T[], count: (item: T) => number) => {
    const known = all.filter((item) => item.sold !== undefined && count(item) >= enough).sort((a, b) => b.sold! - a.sold!);
    const [best, ...others] = known;
    if (!best || !others.length) return undefined;
    const rest = Math.round(sum(others.map((item) => item.sold! * count(item))) / sum(others.map(count)));
    return best.sold! >= rest * 1.15 ? { best, rest } : undefined;
  };
  const day = leader(byWeekday(nights), (item) => item.soldNights);
  if (day) found.push({ id: "weekday", title: `${day.best.name}s sell best`, text: `${day.best.sold} tickets a night, against ${day.rest} on other nights.` });
  const genre = leader(byGenre(nights), (item) => item.soldShows);
  if (genre) found.push({ id: "genre", title: `${genre.best.name} sells best`, text: `${genre.best.sold} tickets a show, against ${genre.rest} for other genres.` });
  const paid = nights.filter((night) => !night.missing && soldBy(actsOf([night])).length);
  const under = paid.filter((night) => night.fees > night.tickets);
  if (paid.length >= enough && under.length) found.push({ id: "fees", title: `Tickets did not cover the fees on ${plural(under.length, "night")}`,
    text: `Out of ${paid.length} nights with all numbers in, before bar sales.` });
  return found;
}
