"use client";

import { useState, type FormEvent } from "react";
import { makeEindkomstFile, type FilingMode } from "@/lib/eindkomst";
import { money, today } from "@/lib/model";
import { displayDate } from "./TaxParts";
import type { buildHonorariumReport } from "@/lib/tax-report";

type Row = ReturnType<typeof buildHonorariumReport>["rows"][number];
type Recipient = { cpr: string; start: string; end: string };

export default function EindkomstExport({
  rows, period, venueCount,
}: {
  rows: Row[];
  period: string;
  venueCount: number;
}) {
  const payments = rows.filter((row) => row.kind === "Payment");
  const [selected, setSelected] = useState<Record<string, Recipient>>({});
  const [payer, setPayer] = useState("");
  const [reporter, setReporter] = useState("");
  const [mode, setMode] = useState<FilingMode>("P");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState("");
  const selection = payments.filter((payment) => Boolean(selected[payment.id]));
  function choose(row: Row, include: boolean) {
    setChecked(false);
    setResult("");
    setError("");
    setSelected((previous) => {
      const current = { ...previous };
      if (include) current[row.id] = { cpr: "", start: row.performedOn, end: row.performedOn };
      else delete current[row.id];
      return current;
    });
  }
  function change(id: string, key: keyof Recipient, value: string) {
    setChecked(false);
    setResult("");
    setSelected((previous) => ({ ...previous, [id]: { ...previous[id], [key]: value } }));
  }
  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !checked || !selection.length) return;
    setError("");
    setResult("");
    setBusy(true);
    try {
      const file = await makeEindkomstFile({
        payer, reporter, mode, today: today(),
        entries: selection.map((row) => ({
          id: row.id, musicianId: row.musicianId, paidOn: row.paidOn, amount: row.amount,
          recipientCpr: selected[row.id].cpr, periodStart: selected[row.id].start,
          periodEnd: selected[row.id].end, approved: checked,
        })),
      });
      const url = URL.createObjectURL(new Blob([file.csv], { type: "text/csv;charset=iso-8859-1" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `eindkomst-${period}-${mode === "T" ? "test" : "production"}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setResult(`Downloaded ${file.rowCount} recipient rows from ${selection.length} selected payments. Batch ${file.batch}. Nothing was submitted.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="eindkomst-form" onSubmit={(event) => void download(event)} autoComplete="off">
      <p>For Danish-resident individuals paid AM-liable B-income only (income type 05, field 36). Leave payroll, company invoices, CVR or foreign recipients, refunds and corrections out of this file.</p>
      <p className="honorarium-fine">CPR numbers are used in your browser and written to the downloaded file. They are not saved to Stagebook or sent to its server. Store the file securely and upload it only in TastSelv Erhverv.</p>
      {venueCount > 1 && <p className="honorarium-fine">Several venues are recorded. Select only payments for the same reporting company. A venue name does not verify its legal payer.</p>}
      <fieldset disabled={busy}>
        <legend>Reporting company</legend>
        <div className="eindkomst-company">
          <label>Reporting obligation number (pligt-SE)
            <input inputMode="numeric" maxLength={10} required value={payer}
              onChange={(event) => { setPayer(event.target.value); setChecked(false); setResult(""); }} />
          </label>
          <label>Reporter number (optional if the same)
            <input inputMode="numeric" maxLength={10} value={reporter} placeholder="Same as pligt-SE"
              onChange={(event) => { setReporter(event.target.value); setChecked(false); setResult(""); }} />
          </label>
          <label>File mode
            <select value={mode} onChange={(event) => {
              setMode(event.target.value === "P" ? "P" : "T"); setChecked(false); setResult("");
            }}>
              <option value="T">Test (T)</option>
              <option value="P">Production (P)</option>
            </select>
          </label>
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Select eligible payments</legend>
        {payments.length ? (
          <ul className="eindkomst-rows">
            {payments.map((row) => {
              const recipient = selected[row.id];
              return <li key={row.id}>
                <label className="eindkomst-select">
                  <input type="checkbox" checked={Boolean(recipient)}
                    onChange={(event) => choose(row, event.target.checked)} />
                  <span><strong>{row.name || "Recipient needs review"}</strong>
                    <span>{[row.band, row.venue, "Paid " + displayDate(row.paidOn)].filter(Boolean).join(" · ")}</span></span>
                  <strong>{money(row.amount)}</strong>
                </label>
                {recipient && <div className="eindkomst-row-fields">
                  <label>Danish CPR number
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={14}
                      required value={recipient.cpr} onChange={(event) => change(row.id, "cpr", event.target.value)} />
                  </label>
                  <label>Work period start
                    <input type="date" required value={recipient.start}
                      onChange={(event) => change(row.id, "start", event.target.value)} />
                  </label>
                  <label>Work period end
                    <input type="date" required value={recipient.end}
                      onChange={(event) => change(row.id, "end", event.target.value)} />
                  </label>
                </div>}
              </li>;
            })}
          </ul>
        ) : <p>No recorded positive payments in this selection.</p>}
      </fieldset>

      <label className="eindkomst-confirm">
        <input type="checkbox" checked={checked} disabled={!selection.length || busy}
          onChange={(event) => setChecked(event.target.checked)} />
        I verified one payer, the recipients, work periods, actual paid dates and amounts, and that these are eligible B-income payments not already filed.
      </label>
      <div className="eindkomst-actions">
        <button type="submit" className="action-primary" disabled={busy || !checked || !selection.length}>
          {busy ? "Preparing file…" : `Download ${mode === "T" ? "test" : "production"} CSV`}
        </button>
        {selection.length > 0 && <span>{selection.length} selected · {money(selection.reduce((sum, row) => sum + row.amount, 0))}</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {result && <p role="status">{result}</p>}
      <p className="honorarium-fine">Upload to <strong>TastSelv Erhverv → eIndkomst → Indberet lønoplysninger - filupload</strong>. Production is selected by default. Choose Test to validate without filing. Check Skat’s receipt before retrying any upload.</p>
      <a target="_blank" rel="noreferrer" href="https://info.skat.dk/data.aspx?oid=2286767">Skattestyrelsen’s CSV specification</a>
    </form>
  );
}
