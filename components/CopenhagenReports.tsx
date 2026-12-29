"use client";

import { useEffect, useState, type FormEvent } from "react";
import { money, today } from "@/lib/model";
import { displayDate } from "./TaxParts";
import type { SettlementPeriod, settlementView } from "@/lib/copenhagen-settlement";

type View = ReturnType<typeof settlementView>;
type Grant = NonNullable<View["grant"]>;
type Concert = View["concerts"][number];

const endpoint = "/api/copenhagen-settlement";
const guidance = "https://www.kk.dk/brug-byen/kultur-og-projektstoette/musik/soeg-tilskud-til-musikeres-loen-honorarstoette";
const periods = { "first-half": "Half-year workbook", annual: "Final-settlement workbook" } as const;

const toNumber = (form: FormData, key: string) => {
  const value = form.get(key);
  return value === null || value === "" ? null : Number(value);
};
const toMinor = (form: FormData, key: string) => {
  const amount = toNumber(form, key);
  return amount === null ? null : Math.round(amount * 100);
};
const genderLabel = (gender: string) => gender === "Prefer not to say" || !gender ? "Gender not stated" : gender;
const toDkk = (amount: number | null | undefined) => amount == null ? "" : amount / 100;

function Amount({ label, name, value, required }: {
  label: string; name: string; value?: number | null; required?: boolean;
}) {
  return <label>{label}<input type="number" inputMode="decimal" step="0.01" min="0"
    name={name} defaultValue={toDkk(value)} required={required} /></label>;
}

function CaseForm({ year, venue, grant, totals, belowTariff = [], busy, onSave, onClose }: {
  year: string; venue: string; grant?: Grant; totals?: View["genderTotals"]; belowTariff?: string[]; busy: boolean;
  onSave: (payload: object) => void; onClose: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      action: "case", caseId: grant?.id, details: {
        year, caseNumber: form.get("caseNumber"), venueName: form.get("venueName"), projectLead: form.get("projectLead"),
        grantPaidMinor: toMinor(form, "grantPaid"), overpaymentMinor: toMinor(form, "overpayment"),
        genderClips: { men: toNumber(form, "men"), women: toNumber(form, "women"), nonBinary: toNumber(form, "nonBinary") },
        declarations: {
          selfPaid: form.get("selfPaid") || null, tariff: form.get("tariff") || null, chargedAdmission: form.get("chargedAdmission") || null,
        },
      },
    });
  }
  return <form className="eindkomst-form copenhagen-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend>{grant ? "Edit grant case" : "Set up grant case"}</legend>
      <div className="eindkomst-company">
        <label>Copenhagen case number<input name="caseNumber" maxLength={100} defaultValue={grant?.caseNumber} required /></label>
        <label>Venue or association<input name="venueName" maxLength={240} defaultValue={grant?.venueName ?? venue} required /></label>
        <label>Project lead and title<input name="projectLead" maxLength={240} defaultValue={grant?.projectLead} /></label>
      </div>
    </fieldset>
    <details className="quiet-disclosure">
      <summary>Final-settlement amounts and declarations</summary>
      <fieldset disabled={busy}>
        <legend>Grant payments</legend>
        <div className="eindkomst-company">
          <Amount label="Grant paid (DKK)" name="grantPaid" value={grant?.grantPaidMinor} />
          <Amount label="Any overpayment (DKK)" name="overpayment" value={grant?.overpaymentMinor} />
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Clip totals from self-reported gender</legend>
        {totals && <p className="fine copenhagen-gender">
          From the musicians’ own answers: {totals.men} men, {totals.women} women, {totals.nonBinary} non-binary
          {totals.notStated > 0 && `, ${totals.notStated} not stated`}
          {totals.unassigned > 0 && `. ${totals.unassigned} ${totals.unassigned === 1 ? "clip isn’t" : "clips aren’t"} assigned to a musician yet: choose who received them in the concert review`}.
          Leave a field empty to use these numbers.
        </p>}
        <div className="eindkomst-company">
          {([["men", "Men"], ["women", "Women"], ["nonBinary", "Non-binary"]] as const).map(([field, label]) => (
            <label key={field}>{label}<input type="number" inputMode="decimal" name={field} min="0" step="0.01"
              placeholder={totals ? String(totals[field]) : undefined}
              defaultValue={grant?.genderClips[field] ?? ""} /></label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Declarations in the municipal form</legend>
        {belowTariff.length > 0 && <p className="fine copenhagen-tariff">
          Paid below DMF&apos;s minimum tariff in a reviewed concert: {belowTariff.join("; ")}
        </p>}
        <div className="eindkomst-company">
          {([["selfPaid", "Venue paid the honoraria"], ["tariff", "All musicians received at least the minimum tariff"],
            ["chargedAdmission", "Admission was charged at every concert"]] as const).map(([field, label]) => (
            <label key={field}>{label}
              <select name={field} defaultValue={grant?.declarations[field] ?? ""}>
                <option value="">Pending review</option><option value="Ja">Yes</option><option value="Nej">No</option>
              </select>
            </label>
          ))}
        </div>
      </fieldset>
    </details>
    <div className="eindkomst-actions">
      <button className="action-primary" disabled={busy}>Save grant case</button>
      {grant && <button className="action-quiet" type="button" onClick={onClose} disabled={busy}>Cancel</button>}
    </div>
  </form>;
}

function ConcertForm({ concert, grant, busy, onSave, onClose }: {
  concert: Concert; grant: Grant; busy: boolean;
  onSave: (payload: object) => void; onClose: () => void;
}) {
  const previous = concert.review;
  const [clips, setClips] = useState(previous?.usedClips ?? concert.musicians);
  const [chosen, setChosen] = useState(() => new Set(previous?.clipMemberIds ?? concert.performers.map(p => p.memberId)));
  const pick = Number.isInteger(clips) && clips > 0 && clips < concert.performers.length;
  const prefer = (key: "ticketPriceMinor" | "entranceIncomeMinor" | "paidHonorariaMinor") =>
    concert.stale ? concert[key] : previous?.[key] ?? concert[key];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({
      action: "concert", caseId: grant.id, bookingId: concert.id, details: {
        usedClips: toNumber(form, "usedClips"), extraordinary: form.has("extraordinary"), concertVenue: form.get("concertVenue"),
        ticketPriceMinor: toMinor(form, "ticketPrice"), entranceIncomeMinor: toMinor(form, "entranceIncome"),
        paidHonorariaMinor: toMinor(form, "paidHonoraria"),
        clipMemberIds: pick ? [...chosen] : undefined, confirmed: form.has("confirmed"),
      },
    });
  }
  return <form className="eindkomst-form copenhagen-form" onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend>Review {concert.act}</legend>
      <p>{concert.stale && "The source record changed. Reconcile the current amounts before saving again. "}{concert.musicians} performed · {concert.paidMusicians} with a linked payment{concert.paidHonorariaMinor !== null
        && " · " + money(concert.paidHonorariaMinor) + " linked honoraria"}</p>
      {concert.belowTariff.length > 0 && <p className="fine copenhagen-tariff">
        Check this before answering the tariff declaration. Paid below DMF&apos;s minimum tariff: {concert.belowTariff.join(", ")}
      </p>}
      <div className="eindkomst-company">
        <label>Concert venue<input name="concertVenue" maxLength={240} placeholder={grant.venueName} defaultValue={previous?.concertVenue} /></label>
        <label>Clips used<input type="number" inputMode="decimal" name="usedClips" step="0.01" min="0"
          max={concert.musicians} value={Number.isNaN(clips) ? "" : clips} required
          onChange={event => setClips(event.target.valueAsNumber)} /></label>
        <Amount label="Ticket price (DKK)" name="ticketPrice" value={prefer("ticketPriceMinor")} required />
        <Amount label="Actual ticket income (DKK)" name="entranceIncome" value={prefer("entranceIncomeMinor")} required />
        <Amount label="Verified honoraria paid (DKK)" name="paidHonoraria" value={prefer("paidHonorariaMinor")} required />
      </div>
      {pick && <fieldset className="copenhagen-clip-members">
        <legend>Who received a clip? Choose {clips}</legend>
        {concert.performers.map(performer => <label key={performer.memberId}>
          <input type="checkbox" checked={chosen.has(performer.memberId)}
            disabled={!chosen.has(performer.memberId) && chosen.size >= clips}
            onChange={event => {
              const next = new Set(chosen);
              if (event.target.checked) next.add(performer.memberId); else next.delete(performer.memberId);
              setChosen(next);
            }} />
          {performer.name}<small>{genderLabel(performer.gender)}</small>
        </label>)}
      </fieldset>}
      {concert.date.slice(5, 7) < "07" && <label className="eindkomst-confirm">
        <input type="checkbox" name="extraordinary" defaultChecked={previous?.extraordinary} />
        Include extraordinary funding in the half-year workbook
      </label>}
      <label className="eindkomst-confirm"><input type="checkbox" name="confirmed" required />
        I reconciled these amounts and checked the concert against the award terms.
      </label>
    </fieldset>
    <div className="eindkomst-actions">
      <button className="action-primary" disabled={busy}>Save concert review</button>
      <button className="action-quiet" type="button" disabled={busy} onClick={onClose}>Cancel</button>
    </div>
  </form>;
}

export default function CopenhagenReports({ years }: { years: readonly string[] }) {
  const currentYear = today().slice(0, 4);
  const [year, setYear] = useState(currentYear);
  const [caseId, setCaseId] = useState("");
  const [view, setView] = useState<View>();
  const [editing, setEditing] = useState<"case" | "new" | string>();
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const yearOptions = [...new Set([year, currentYear, String(Number(currentYear) - 1), ...years])].filter(value => /^20\d\d$/.test(value)).sort().reverse();
  const grant = view?.grant;
  const reviewed = view?.concerts.filter(row => row.review) ?? [];
  const half = reviewed.filter(row => row.date.slice(5, 7) < "07" || row.review!.performedOn.slice(5, 7) < "07");
  const annual = reviewed.filter(row => row.review!.usedClips > 0);

  async function load(signal?: AbortSignal) {
    const params = new URLSearchParams({ year, ...(caseId && { case: caseId }) });
    const response = await fetch(endpoint + "?" + params, { cache: "no-store", signal });
    if (!response.ok) throw Error("Could not load Copenhagen reporting. Try the year or case again.");
    setView(await response.json());
  }

  useEffect(() => {
    const controller = new AbortController();
    setView(undefined);
    setError("");
    setNotice("");
    setEditing(undefined);
    setShowAll(false);
    load(controller.signal).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [year, caseId]);

  async function save(payload: object) {
    if (!view || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, revision: view.revision }) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) await load();
        throw Error(result.error || "Could not save Copenhagen reporting details.");
      }
      setView(result);
      setEditing(undefined);
      setNotice("Grant details saved.");
      if (result.grant?.id && result.grant.id !== grant?.id) setCaseId(result.grant.id);
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(period: SettlementPeriod) {
    if (!grant || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const url = endpoint + "?" + new URLSearchParams({ year, case: grant.id, workbook: period });
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        const { error } = await response.json();
        if (response.status === 409) await load();
        throw Error(error || "Could not prepare the Copenhagen workbook.");
      }
      const file = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = file;
      anchor.download = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] || "copenhagen-settlement.xlsx";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(file), 30_000);
      setNotice(periods[period] + " downloaded.");
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows = view?.concerts.filter(row => showAll || row.review) ?? [];
  return <section className="desk-portal-card desk-authority-reports copenhagen-reports" aria-labelledby="copenhagen-title">
    <header>
      <div><h2 id="copenhagen-title">Copenhagen honorarium support</h2><p>Review concerts and prepare the municipality’s Excel workbooks. <a href={guidance} target="_blank" rel="noreferrer">Read the guidance ↗</a></p></div>
      <label className="desk-workbook-year">Year
        <select value={year} disabled={busy} onChange={(event) => { setYear(event.target.value); setCaseId(""); }}>
          {yearOptions.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>
    </header>
    <div className="copenhagen-content">
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!view && !error && <p role="status">Loading grant cases…</p>}
      {view && <>
        {grant && <div className="eindkomst-actions">
          <label>Grant case{" "}
            <select value={grant.id} disabled={busy} onChange={event => setCaseId(event.target.value)}>
              {view.cases.map(item => <option key={item.id} value={item.id}>{item.caseNumber}</option>)}
            </select>
          </label>
          <button type="button" className="action-quiet" disabled={busy} onClick={() => setEditing("case")}>Edit grant case</button>
          <button type="button" className="action-quiet" disabled={busy} onClick={() => setEditing("new")}>Add grant case</button>
        </div>}
        {(!grant || editing === "case" || editing === "new") && <CaseForm key={year + editing + grant?.id}
          year={year} venue={view.venueName} grant={editing === "case" ? grant ?? undefined : undefined}
          totals={editing === "case" ? view.genderTotals : null}
          belowTariff={editing === "case" ? reviewed.filter(row => row.belowTariff.length).map(row => `${row.act} (${row.belowTariff.join(", ")})`) : []}
          busy={busy}
          onSave={payload => void save(payload)} onClose={() => setEditing(undefined)} />}
        {editing === "new" && grant && <button type="button" className="action-quiet" disabled={busy} onClick={() => setEditing(undefined)}>Cancel new case</button>}
        {grant && <>
          <div className="copenhagen-downloads">
            {([["first-half", half], ["annual", annual]] as const).map(([period, concerts]) => (
              <button type="button" key={period} className="secondary"
                disabled={busy || !concerts.length || concerts.some(row => row.stale) || !!view.missingReviews.length}
                onClick={() => void download(period)}>
                {periods[period]} <small>{concerts.length} {concerts.length === 1 ? "concert" : "concerts"}</small>
              </button>
            ))}
          </div>
          <p>Attach the concert programme to the half-year return. It lists every concert held from January to June, from the booking register; print it or save it as a PDF. Check the award letter for the final declarations, signatures and any auditor requirements.</p>
          <div className="copenhagen-downloads">
            <a className="button secondary" target="_blank" rel="noreferrer"
              href={endpoint + "?" + new URLSearchParams({ year, case: grant.id, programme: "first-half" })}>Concert programme, January–June</a>
            <a className="button secondary" target="_blank" rel="noreferrer"
              href={endpoint + "?" + new URLSearchParams({ year, case: grant.id, programme: "annual" })}>Concert programme, full year</a>
          </div>
          <div className="honorarium-report-heading">
            <h3>Concert reviews</h3>
            <label className="eindkomst-confirm"><input type="checkbox" checked={showAll} onChange={event => setShowAll(event.target.checked)} />Show eligible concerts</label>
          </div>
          {!rows.length && <p>{view.concerts.length ? "Show eligible concerts to review the first concert for this case." : "No confirmed concerts to review for this year."}</p>}
          <ul className="eindkomst-rows">
            {rows.map(row => <li key={row.id}>
              <div className="copenhagen-concert">
                <div><strong>{row.act}</strong><small>{displayDate(row.date)} · {row.musicians} performed</small></div>
                <div><strong>{row.review ? row.review.usedClips + (row.review.usedClips === 1 ? " clip" : " clips") : row.otherCase ? "Assigned to " + row.otherCase : "Awaiting review"}</strong>
                  {row.unlinkedRefunds > 0 ? <small>Link the refund in Payment history</small>
                    : row.review && <small>{row.stale ? "Booking or payment changed" : money(row.review.paidHonorariaMinor) + " honoraria paid"}</small>}
                </div>
                <div className="eindkomst-actions">
                  {row.eligible && !row.otherCase && <button type="button" className="action-quiet" disabled={busy}
                    onClick={() => setEditing(editing === row.id ? undefined : row.id)}>{row.review ? "Review again" : "Review concert"}</button>}
                  {row.review && <button type="button" className="action-quiet" disabled={busy}
                    onClick={() => void save({ action: "exclude", caseId: grant.id, bookingId: row.id })}>Remove from case</button>}
                </div>
              </div>
              {editing === row.id && row.eligible && <ConcertForm key={row.id} concert={row} grant={grant} busy={busy}
                onSave={payload => void save(payload)} onClose={() => setEditing(undefined)} />}
            </li>)}
            {view.missingReviews.map(id => <li key={id}>A reviewed concert is no longer available.{" "}
              <button type="button" className="action-quiet" disabled={busy}
                onClick={() => void save({ action: "exclude", caseId: grant.id, bookingId: id })}>Remove from case</button>
            </li>)}
          </ul>
        </>}
      </>}
    </div>
  </section>;
}
