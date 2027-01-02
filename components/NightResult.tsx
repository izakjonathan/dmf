"use client";

import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { deviceName, rememberDeviceName } from "@/lib/device-name";
import { money, today } from "@/lib/basics";
import type { BarSales, MonthResult, NightResult } from "@/lib/night-result";
import { chevron, StatusMark } from "./CalmBookings";
import { monthYear, noon, shortDay } from "@/lib/day-format";
import { plural } from "@/lib/headline";
import { keepResult, keptResult } from "@/lib/kept-results";
import type { View } from "./BookingParts";

const savedAt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" });
const address = "/api/night-results";

/** Loads one night or one month, and again when something was saved elsewhere. */
export function useResults<T>(query: string, revision: number) {
  const [loaded, setLoaded] = useState<{ query: string; value: T } | undefined>(() => {
    const value = keptResult(query);
    return value === undefined ? undefined : { query, value: value as T };
  });
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(address + query, { cache: "no-store", signal });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || "Could not load the result. Try again.");
      if (signal?.aborted) return;
      setError("");
      keepResult(query, value);
      setLoaded({ query, value });
    } catch (issue) {
      if (!signal?.aborted) setError((issue as Error).message);
    }
  }, [query]);
  useEffect(() => {
    const stop = new AbortController();
    void load(stop.signal);
    return () => stop.abort();
  }, [load, revision]);
  return { value: loaded?.query === query ? loaded.value : undefined, error, load, set: (value: T) => setLoaded({ query, value }) };
}

/** The result of one night, with the field for bar sales. Only for a computer: the phone's pages must not show it. */
export function NightResultCard({ date, revision, onSaved }: { date: string; revision: number; onSaved?: () => void }) {
  const { value, error, load, set } = useResults<{ night: NightResult | null }>("?date=" + date, revision);
  const [editing, setEditing] = useState(false);
  const night = value?.night;
  if (!night) return error ? <section className="night-result" aria-label="Result of the night">
    <p role="alert">{error}</p><button type="button" className="desk-soft" onClick={() => void load()}>Try again</button></section>
    : value ? null : <section className="night-result" aria-label="Result of the night" aria-busy="true"><p role="status">Loading the result…</p></section>;
  const { tickets, bar, fees, missing, upcoming, waiting, result } = night;

  return (
    <section className="night-result" aria-labelledby={"night-result-" + date}>
      <div className="night-sum">
        <h3 id={"night-result-" + date}>Result{missing.length > 0 && <span className="desk-pill" data-kind="problem"><StatusMark kind="problem" />Not complete</span>}</h3>
        <p className="night-total">{result === undefined ? "After the show" : waiting ? "Not ready yet" : money(result)}</p>
        <p>After musician fees, before other costs</p>
      </div>
      <dl>
        <div><dt>Ticket income</dt><dd><b>{upcoming ? "After the show" : tickets.entered ? money(tickets.amount) : "Not entered"}</b>
          {tickets.freeEntry ? "Free entry" : upcoming || !tickets.entered ? "Excl. VAT" : `${plural(tickets.sold, "ticket")} sold, excl. VAT`}</dd></div>
        <div><dt>Bar sales</dt><dd><b>{bar ? money(bar.amount) : upcoming ? "After the show" : "Not entered"}</b>
          {bar ? `Excl. VAT. ${bar.by}, ${savedAt.format(new Date(bar.at))}` : "Excl. VAT"}</dd></div>
        <div><dt>Musician fees</dt><dd><b>{money(fees.amount)}</b>{fees.expected ? "Expected" : "For those who played"}</dd></div>
      </dl>
      {missing.length > 0 && <p>Still missing: {missing.join(", ")}.</p>}
      {!upcoming && (editing
        ? <BarSalesForm date={date} bar={bar} onCancel={() => setEditing(false)} onSaved={(saved) => { set({ night: saved }); setEditing(false); onSaved?.(); }} />
        : <div><button type="button" className="desk-soft" onClick={() => setEditing(true)}>{bar ? "Change bar sales" : "Enter bar sales"}</button></div>)}
    </section>
  );
}

function BarSalesForm({ date, bar, onCancel, onSaved }: {
  date: string;
  bar?: BarSales;
  onCancel: () => void;
  onSaved: (night: NightResult) => void;
}) {
  const [seen, setSeen] = useState(bar?.at ?? null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const typed = String(fields.get("amount") ?? "").trim(), by = String(fields.get("by") ?? "").trim();
    setBusy(true);
    setProblem("");
    try {
      const response = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, amount: typed === "" ? null : Math.round(Number(typed) * 100), by, seen }) });
      const saved = await response.json() as { night: NightResult; error?: string; current?: BarSales | null };
      if (response.ok) {
        rememberDeviceName(by);
        return onSaved(saved.night);
      }
      if (saved.current !== undefined) setSeen(saved.current?.at ?? null);
      setProblem((saved.error || "Could not save. Try again.") + (saved.current === undefined ? "" : saved.current
        ? ` It now says ${money(saved.current.amount)}, entered by ${saved.current.by}. Save again to replace it.` : " It is empty now. Save again to enter yours."));
    } catch {
      setProblem("Could not save. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <label>Bar sales, kr. excl. VAT
        <input name="amount" type="number" inputMode="decimal" min="0" max="1000000" step="0.01" defaultValue={bar ? bar.amount / 100 : ""} autoFocus /></label>
      <label>Your name
        <input name="by" autoComplete="name" required minLength={2} maxLength={300} defaultValue={deviceName()} /></label>
      <button type="submit" className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      <button type="button" className="desk-soft" onClick={onCancel}>Cancel</button>
      {problem ? <p className="night-problem" role="alert">{problem}</p> : <p>Leave empty if you don’t know it</p>}
    </form>
  );
}

const heads = <thead><tr><th scope="col">Night</th><th scope="col">Tickets</th><th scope="col">Bar</th><th scope="col">Fees</th><th scope="col">Result</th></tr></thead>;

/** Every night of a month that has been, newest first, with what it brought in. */
export function NightsReport({ revision, initialMonth, bookings }: { revision: number; initialMonth?: string; bookings: readonly View[] }) {
  const [month, setMonth] = useState(() => initialMonth || today().slice(0, 7));
  const [open, setOpen] = useState("");
  const { value, error, load } = useResults<MonthResult>("?month=" + month, revision);
  const step = (by: number) => {
    const next = noon(month + "-15");
    next.setUTCMonth(next.getUTCMonth() + by);
    setOpen("");
    setMonth(next.toISOString().slice(0, 7));
  };
  const total = value?.total;
  const played = bookings.filter((booking) => booking.date.startsWith(month + "-") && booking.date <= today() && !booking.cancelled && !booking.tentative && !booking.retentionArchived);
  // The nights are known before their numbers are, so the table has its full height from the start.
  const known = value ? [] : [...new Set(played.map((booking) => booking.date))].sort().reverse();

  return (
    <section className="nights-report desk-card" aria-labelledby="nights-title">
      <header>
        <h2 id="nights-title">Nights <span aria-live="polite">{monthYear.format(noon(month + "-15"))}</span></h2>
        <div className="month-step">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)}>{chevron("left")}</button>
          <button type="button" disabled={month === today().slice(0, 7)} onClick={() => { setOpen(""); setMonth(today().slice(0, 7)); }}>This month</button>
          <button type="button" aria-label="Next month" disabled={month >= today().slice(0, 7)} onClick={() => step(1)}>{chevron("right")}</button>
        </div>
      </header>
      {error ? <p role="alert">{error} <button type="button" className="desk-soft" onClick={() => void load()}>Try again</button></p>
        : !value || !total ? <>
          {known.length > 0 && <table aria-hidden="true">
            {heads}
            <tbody>{known.map((date) => <tr key={date}><td><span className="night-open">{shortDay.format(noon(date))}<small>{played.filter((booking) => booking.date === date).map((booking) => booking.act).join(", ")}</small></span></td>
              <td data-label="Tickets">…</td><td data-label="Bar">…</td><td data-label="Fees">…</td><td data-label="Result">…</td></tr>)}</tbody>
            {/* A month with only tonight in it has no total. */}
            {known.some((date) => date < today()) && <tfoot><tr><th scope="row">Total</th><td data-label="Tickets">…</td><td data-label="Bar">…</td><td data-label="Fees">…</td><td data-label="Result">…</td></tr></tfoot>}
          </table>}
          <p role="status">Loading the nights…</p></>
        : !value.nights.length ? <p>No shows have taken place in this month.</p>
        : <>
          <table>
            {heads}
            <tbody>{value.nights.map((night) => <Fragment key={night.date}>
              <tr>
                <td><button type="button" className="night-open" aria-expanded={open === night.date} onClick={() => setOpen(open === night.date ? "" : night.date)}>
                  {shortDay.format(noon(night.date))}<small>{night.acts.join(", ")}</small></button></td>
                <td data-label="Tickets">{night.tickets.freeEntry ? "Free entry" : night.tickets.entered ? money(night.tickets.amount) : "Not entered"}</td>
                <td data-label="Bar">{night.bar ? money(night.bar.amount) : "Not entered"}</td>
                <td data-label="Fees">{money(night.fees.amount)}{night.fees.expected && <small>Expected</small>}</td>
                <td data-label="Result">{night.waiting ? "Not ready yet" : money(night.result!)}{night.missing.length > 0 && !night.waiting && <small>Not complete</small>}</td>
              </tr>
              {open === night.date && <tr className="night-detail"><td colSpan={5}><NightResultCard date={night.date} revision={revision} onSaved={() => void load()} /></td></tr>}
            </Fragment>)}</tbody>
            {total.nights > 0 && <tfoot><tr><th scope="row">Total for {plural(total.nights, "night")}</th><td data-label="Tickets">{money(total.tickets)}</td><td data-label="Bar">{total.withoutBar === total.nights ? "Not entered" : money(total.bar)}</td>
              <td data-label="Fees">{money(total.fees)}</td><td data-label="Result">{money(total.result)}</td></tr></tfoot>}
          </table>
          <p>{[value.nights.some((night) => night.waiting) && "Tonight counts once you record who played.", !total.nights ? "" : total.incomplete ? `${plural(total.incomplete, "night")} not complete.` : "",
            total.withoutBar && `Bar sales are not entered for ${plural(total.withoutBar, "night")}.`,
            "Tickets and bar sales excl. VAT. Result is after musician fees, before other costs."].filter(Boolean).join(" ")}</p>
        </>}
    </section>
  );
}
