"use client";

import { Amount } from "./CalmMotion";
import { useMemo, useState } from "react";
import { money, today, type Payment } from "@/lib/model";
import { buildHonorariumReport, honorariumReviewCsv } from "@/lib/tax-report";
import EindkomstExport from "./EindkomstExport";
import PaymentReporting from "./PaymentReporting";
import { WorkspaceIcon } from "./WorkspaceChrome";

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
const monthLabel = (index: number) => monthName.format(new Date(Date.UTC(2020, index)));
const displayDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) ? date.split("-").reverse().join(".") : date || "Not recorded";
const chunk = 40;

export default function TaxReporting({ payments, database, control }: {
  payments: readonly Payment[]; database?: boolean; control: boolean;
}) {
  const currentYear = today().slice(0, 4);
  const liveReporting = database && control;
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState("");
  const [venue, setVenue] = useState("");
  const [limit, setLimit] = useState(chunk);
  const [uploadOpen, setUploadOpen] = useState(false);
  const years = [...new Set([currentYear, ...payments.map((p) => p.paidOn.slice(0, 4))])]
    .filter((value) => /^\d{4}$/.test(value)).sort().reverse();
  const venues = [...new Set(payments.filter((p) => p.paidOn.startsWith(year + "-")).map((p) => p.venue))]
    .filter(Boolean).sort((a, b) => a.localeCompare(b));
  const scopedVenue = venues.includes(venue) ? venue : "";
  const report = useMemo(() => buildHonorariumReport(payments, { year, month, venue: scopedVenue }),
    [payments, year, month, scopedVenue]);

  const allRows = useMemo(() => liveReporting ? buildHonorariumReport(payments, { year }).rows : [], [payments, year, liveReporting]);

  function download() {
    const url = URL.createObjectURL(new Blob([honorariumReviewCsv(report)], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "stagebook-honorarium-review-" + year + (month ? "-" + month : "") + ".csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  return (
    <section className="honorarium-report" aria-label="Honorarium reporting">
      <div className="honorarium-filters">
        <label>Payment year<select value={year} onChange={(event) => {
          setYear(event.target.value); setMonth(""); setVenue(""); setLimit(chunk);
        }}>{years.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Payment month<select value={month} onChange={(event) => {
          setMonth(event.target.value); setLimit(chunk);
        }}><option value="">All months</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={String(i + 1).padStart(2, "0")}>{monthLabel(i)}</option>)}
        </select></label>
        {venues.length > 1 && <label>Recorded venue<select value={scopedVenue} onChange={(event) => {
          setVenue(event.target.value); setLimit(chunk);
        }}><option value="">All venues</option>{venues.map((name) => <option key={name}>{name}</option>)}</select></label>}
      </div>

      <dl className="honorarium-totals" aria-label="Recorded payment totals">
        {control ? <div className="today-stage side-stage">
          <dt><span className="stage-when desk-glass">Paid out</span></dt>
          <dd className="stage-panel desk-glass"><span><Amount value={report.paid} /></span></dd>
        </div> : <div><dt>Paid out</dt><dd>{money(report.paid)}</dd></div>}
        <div><dt>Refunds to reconcile</dt><dd><Amount value={report.refunds} /></dd></div>
        <div><dt>Payment entries</dt><dd>{report.rows.filter((row) => row.kind === "Payment").length}</dd></div>
      </dl>

      {database && !control && <a className="button secondary" href="/control?view=tax-reporting">Open tax reporting in Control</a>}
      {!database && <section className="honorarium-guide eindkomst-panel" aria-labelledby="eindkomst-heading">
        <div className="honorarium-report-heading">
          <h2 id="eindkomst-heading">eIndkomst upload file</h2>
          <button type="button" className="secondary" aria-expanded={uploadOpen}
            aria-controls="eindkomst-options" onClick={() => setUploadOpen((value) => !value)}>
            {uploadOpen ? "Close and clear CPR" : "Prepare upload file"}
          </button>
        </div>
        <p>Use a month or the whole year. Each entry keeps its original payment date and period; a year’s file is not an annual lump-sum filing.</p>
        <div id="eindkomst-options">{uploadOpen && <EindkomstExport key={JSON.stringify([year, month, scopedVenue, report.rows.map(({ id, musicianId, name, paidOn, performedOn, amount }) => [id, musicianId, name, paidOn, performedOn, amount])])}
          rows={report.rows} period={year + (month ? "-" + month : "")}
          venueCount={new Set(report.rows.map((row) => row.venue)).size} />}</div>
      </section>}

      <details className="honorarium-guide quiet-disclosure">
        <summary>Before reporting</summary>
        <p>Reconcile each month with the company’s bank or cash records and check what’s already filed. Confirm the paying entity, recipient and tax treatment with payroll or your accountant. Stagebook doesn’t classify payments from a CPR or CVR number.</p>
        <p>Use the actual amount paid, not the DMF reference. Review refunds against the original filing instead of subtracting them from a new submission.</p>
        <p>For amounts you’ve confirmed as AM-liable B-income, Skattestyrelsen’s manual route is <strong>Indkomsttype 05</strong>, <strong>felt 36</strong>. Verify the work period and use the actual payment date.</p>
        <div className="honorarium-source-links">
          <a target="_blank" rel="noreferrer" href="https://skat.dk/erhverv/ansatte-og-loen/indberet-loen-eindkomst/letloen/saadan-indberetter-du-i-letloen">Skattestyrelsen guidance</a>
          <a target="_blank" rel="noreferrer" href="https://dmf.dk/Kontrakterogaftaler">DMF reporting guidance</a>
          <a target="_blank" rel="noreferrer" href="https://dmf.dk/tariffer">DMF tariff reference</a>
        </div>
      </details>

      {report.months.length > 0 && !month && <section aria-labelledby="honorarium-months">
        <h2 id="honorarium-months">By payment month</h2>
        <ul className="honorarium-months">
          {report.months.map((group) => <li key={group.month}>
            <button type="button" className="action-quiet"
              onClick={() => { setMonth(group.month.slice(5)); setLimit(chunk); }}>
              <span>{monthLabel(Number(group.month.slice(5)) - 1)}</span>
              <strong>{money(group.paid)}</strong><WorkspaceIcon name="arrow" />
            </button>
          </li>)}
        </ul>
      </section>}

      <section aria-labelledby="honorarium-entries">
        <div className="honorarium-report-heading">
          <h2 id="honorarium-entries">Payment records</h2>
          <div className="honorarium-downloads">
            <a className="button secondary" download
              href={"/api/accountant-ledger?" + new URLSearchParams(month ? { year, month } : { year })}>Accountant ledger</a>
            <button type="button" className="secondary" disabled={!report.rows.length}
              onClick={download}>Review CSV</button>
          </div>
        </div>
        <p className="honorarium-fine">The accountant ledger lists every payment record for the period by voucher number, voided ones included, with tax treatment, SKAT status and bank reference. Neither file contains CPR numbers, bank details or emails.</p>
        {(report.voided > 0 || report.tests > 0 || report.needsReview > 0) && <p className="honorarium-fine">
          Excluded: {report.voided} voided, {report.tests} tagged test and {report.needsReview} invalid or duplicate records.
        </p>}
        {liveReporting && <PaymentReporting rows={allRows} scopedRows={report.rows}
          refundedPaymentIds={new Set(payments.filter(row => row.kind === "Refund" && !row.voidReason && row.originalPaymentId)
            .map(row => row.originalPaymentId!))}
          period={year + (month ? "-" + month : "")} venue={scopedVenue} limit={limit} />}
        {!liveReporting && report.rows.length > 0 && <ul className="honorarium-entries">
          {report.rows.slice(0, limit).map((row) => <li key={row.id}>
            <div>
              <strong>{row.name || "Recipient needs review"}</strong>
              <span>{[row.band, row.venue].filter(Boolean).join(" · ") || "Venue not recorded"}</span>
            </div>
            <div>
              <span>Paid {displayDate(row.paidOn)}</span>
              <span>Performed {displayDate(row.performedOn)}</span>
            </div>
            <div>
              <strong>{row.kind === "Refund" ? "Refund " + money(row.amount) : money(row.amount)}</strong>
              {row.kind === "Refund" ? <span>Check original filing</span> : row.benchmark !== null &&
                <span>DMF reference {money(row.benchmark)}{row.amount < row.benchmark ? " · below reference" : ""}</span>}
            </div>
          </li>)}
        </ul>}
        {!report.rows.length && <p className="honorarium-fine" role="status">No recorded payments or refunds for this selection.</p>}
        {limit < report.rows.length && <button type="button" className="action-quiet"
          onClick={() => setLimit((value) => value + chunk)}>Show more records</button>}
      </section>
    </section>
  );
}
