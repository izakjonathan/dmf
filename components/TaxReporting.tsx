"use client";

import { Amount } from "./CalmMotion";
import { useMemo, useState } from "react";
import { money, today, type Payment } from "@/lib/model";
import { buildHonorariumReport, honorariumReviewCsv } from "@/lib/tax-report";
import EindkomstExport from "./EindkomstExport";
import PaymentReporting from "./PaymentReporting";
import { paidAndPlayed, playedWith, type TaxParts } from "./TaxParts";
import { WorkspaceIcon } from "./WorkspaceChrome";

const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" });
const monthLabel = (index: number) => monthName.format(new Date(Date.UTC(2020, index)));
/** Enough to see the latest payments, and still reach the files under them on a phone. */
const chunk = 12;

export default function TaxReporting({ payments, database }: {
  payments: readonly Payment[]; database?: boolean;
}) {
  const currentYear = today().slice(0, 4);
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

  const allRows = useMemo(() => database ? buildHonorariumReport(payments, { year }).rows : [], [payments, year, database]);

  function download() {
    const url = URL.createObjectURL(new Blob([honorariumReviewCsv(report)], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "stagebook-honorarium-review-" + year + (month ? "-" + month : "") + ".csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const paidEntries = report.rows.filter((row) => row.kind === "Payment").length;
  const refunds = report.rows.length - paidEntries;
  const period = year + (month ? "-" + month : "");

  const page = ({ action, note, form, message, files, entries }: TaxParts) => (
    <section className="honorarium-report tax-page" aria-label="Honorarium reporting">
      <div className="desk-card tax-top">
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
        <dl className="tax-totals" aria-label="Recorded payment totals">
          <div><dt>Paid out</dt><dd className="tax-paid"><Amount value={report.paid} /></dd></div>
          <div><dt>Payments</dt><dd>{paidEntries}</dd></div>
          <div data-kind={refunds ? "problem" : undefined}><dt>Refunds to reconcile</dt><dd>{money(report.refunds)}</dd></div>
        </dl>
        <div className="tax-do">{action}{note && <p role="status">{note}</p>}</div>
        {message}
        {form}
      </div>

      <div className="tax-split">
        <div className="tax-main">
          {files}
          <section className="desk-card" aria-labelledby="honorarium-entries">
            <h2 id="honorarium-entries">Payment records <span>{report.rows.length}</span></h2>
            {(report.voided > 0 || report.tests > 0 || report.needsReview > 0) && <p className="honorarium-fine">
              Excluded: {report.voided} voided, {report.tests} tagged test and {report.needsReview} invalid or duplicate records.
            </p>}
            {entries}
            {!report.rows.length && <p className="honorarium-fine" role="status">No recorded payments or refunds for this selection.</p>}
            {limit < report.rows.length && <button type="button" className="desk-soft"
              onClick={() => setLimit((value) => value + 40)}>Show more records</button>}
          </section>
        </div>

        <div className="tax-side">
          {report.months.length > 0 && !month && <section className="desk-card" aria-labelledby="honorarium-months">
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

          <section className="desk-card" aria-labelledby="tax-accountant">
            <h2 id="tax-accountant">For your accountant</h2>
            <div className="honorarium-downloads">
              <a className="button secondary" download
                href={"/api/accountant-ledger?" + new URLSearchParams(month ? { year, month } : { year })}>Accountant ledger</a>
              <button type="button" className="secondary" disabled={!report.rows.length}
                onClick={download}>Review CSV</button>
            </div>
            <details className="quiet-disclosure">
              <summary>What is in the files</summary>
              <p>The accountant ledger lists every payment record for the period by voucher number, voided ones included, with tax treatment, SKAT status and bank reference. Neither file contains CPR numbers, bank details or emails.</p>
            </details>
          </section>

          <section className="desk-card" aria-label="Help with reporting">
            <details className="quiet-disclosure">
              <summary>Before reporting</summary>
              <p>Use a month or the whole year. Each entry keeps its original payment date and period; a year’s file is not an annual lump-sum filing.{database && " Upload production files in TastSelv Erhverv and record the receipt here."}</p>
              <p>Reconcile each month with the company’s bank or cash records and check what’s already filed. Confirm the paying entity, recipient and tax treatment with payroll or your accountant. Stagebook doesn’t classify payments from a CPR or CVR number.</p>
              <p>Use the actual amount paid, not the DMF reference. Review refunds against the original filing instead of subtracting them from a new submission.</p>
              <p>For amounts you’ve confirmed as AM-liable B-income, Skattestyrelsen’s manual route is <strong>Indkomsttype 05</strong>, <strong>felt 36</strong>. Verify the work period and use the actual payment date.</p>
              <div className="honorarium-source-links">
                <a target="_blank" rel="noreferrer" href="https://skat.dk/erhverv/ansatte-og-loen/indberet-loen-eindkomst/letloen/saadan-indberetter-du-i-letloen">Skattestyrelsen guidance</a>
                <a target="_blank" rel="noreferrer" href="https://dmf.dk/Kontrakterogaftaler">DMF reporting guidance</a>
                <a target="_blank" rel="noreferrer" href="https://dmf.dk/tariffer">DMF tariff reference</a>
              </div>
            </details>
          </section>
        </div>
      </div>
    </section>
  );

  if (database) return <PaymentReporting rows={allRows} scopedRows={report.rows}
    refundedPaymentIds={new Set(payments.filter(row => row.kind === "Refund" && !row.voidReason && row.originalPaymentId)
      .map(row => row.originalPaymentId!))}
    period={period} venue={scopedVenue} limit={limit}>{page}</PaymentReporting>;

  return page({
    action: <button type="button" className={uploadOpen ? "desk-soft" : "calm-primary"} aria-expanded={uploadOpen}
      aria-controls="eindkomst-options" onClick={() => setUploadOpen((value) => !value)}>
      {uploadOpen ? "Close and clear CPR" : "Prepare upload file"}</button>,
    note: null,
    form: <div id="eindkomst-options" hidden={!uploadOpen}>{uploadOpen && <EindkomstExport key={JSON.stringify([year, month, scopedVenue, report.rows.map(({ id, musicianId, name, paidOn, performedOn, amount }) => [id, musicianId, name, paidOn, performedOn, amount])])}
      rows={report.rows} period={period}
      venueCount={new Set(report.rows.map((row) => row.venue)).size} />}</div>,
    entries: report.rows.length > 0 && <ul className="honorarium-entries">
      {report.rows.slice(0, limit).map((row) => <li key={row.id}>
        <div>
          <strong>{row.name || "Recipient needs review"}</strong>
          <span>{playedWith(row)}</span><span>{paidAndPlayed(row)}</span>
        </div>
        <div>
          <strong>{row.kind === "Refund" ? "Refund " + money(row.amount) : money(row.amount)}</strong>
          {row.kind === "Refund" ? <span>Check original filing</span> : row.benchmark !== null &&
            <span>DMF reference {money(row.benchmark)}{row.amount < row.benchmark ? " · below reference" : ""}</span>}
        </div>
      </li>)}
    </ul>,
  });
}
