"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { money, today } from "@/lib/model";
import { treatments, type FilingBatch, type TaxReview } from "@/lib/payment-reporting";
import type { SuggestedTreatment } from "@/lib/reporting-deadlines";
import type { buildHonorariumReport } from "@/lib/tax-report";
import { displayDate, paidAndPlayed, playedWith, type TaxParts } from "./TaxParts";

type Row = ReturnType<typeof buildHonorariumReport>["rows"][number];
type Batch = Omit<FilingBatch, "checksum">;
type ReportingView = {
  revision: number; reviews: Record<string, TaxReview>; batches: Batch[];
  suggestions?: Record<string, SuggestedTreatment>; payer?: string;
};
type Task = { type: "file" } | { type: "download" | "receipt" | "discard"; batchId: string };
const endpoint = "/api/payment-reporting";
const outcome = { accepted: "Accepted", rejected: "Rejected in full", partial: "Partially accepted" } as const;

function batchStatus(batch: Batch) {
  if (batch.receipt) return outcome[batch.receipt.result];
  return batch.discardedAt ? "Preparation withdrawn" : "Awaiting receipt";
}

function reviewStatus(review?: TaxReview, batch?: Batch) {
  if (batch?.receipt?.result === "accepted") return "Filed";
  if (batch?.receipt?.result === "partial") return "Partial receipt";
  if (batch) return "File prepared";
  if (!review) return "Needs classification";
  return review.treatment === "b-income" ? "Ready for eIndkomst" : treatments[review.treatment];
}

function concertMonth(date: string) {
  const [year, month] = date.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = date.slice(0, 7);
  return { start: prefix + "-01", end: prefix + "-" + String(last).padStart(2, "0") };
}

function ReviewForm({ row, review, suggestion, payer, busy, onSave, onClose }: {
  row: Row; review?: TaxReview; suggestion?: SuggestedTreatment; payer?: string; busy: boolean;
  onSave: (values: object) => void; onClose: () => void;
}) {
  const [treatment, setTreatment] = useState<string>(review?.treatment ?? suggestion?.treatment ?? "");
  const bIncome = review?.treatment === "b-income" ? review : undefined;
  const external = review?.treatment === "filed-elsewhere" ? review : undefined;
  // SKAT's income period is the whole month the concert was played in.
  const { start: monthStart, end: monthEnd } = concertMonth(row.performedOn || row.paidOn);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    onSave({ ...values, ...(treatment === "b-income" && { confirmed: values.confirmed === "on" }) });
  }
  return <form className="eindkomst-form payment-reporting-review" onSubmit={submit}>
    <fieldset disabled={busy}>
      <legend>Review {row.name}</legend>
      <div className="eindkomst-company">
        <label>Tax treatment
          <select name="treatment" value={treatment} onChange={(event) => setTreatment(event.target.value)} required>
            <option value="">Choose treatment</option>
            {Object.entries(treatments).map(([key, label]) => <option key={key} value={key} disabled={Boolean(external && key !== "filed-elsewhere")}>{label}</option>)}
          </select>
        </label>
        {treatment === "b-income" && <>
          <label>Reporting obligation number (pligt-SE)
            <input name="payer" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} defaultValue={bIncome?.payer ?? payer} required />
          </label>
          <label>Work period start<input name="periodStart" type="date" defaultValue={bIncome?.periodStart ?? monthStart} required /></label>
          <label>Work period end<input name="periodEnd" type="date" defaultValue={bIncome?.periodEnd ?? monthEnd} required /></label>
        </>}
        {treatment === "filed-elsewhere" && <>
          <label>Authority receipt reference<input name="receiptReference" maxLength={64} defaultValue={external?.receiptReference} required /></label>
          <label>Receipt date<input name="receiptDate" type="date" min={row.paidOn} max={today()} defaultValue={external?.receiptDate} required /></label>
        </>}
      </div>
      {!review && suggestion && <p className="fine">Suggested from the musician&apos;s details: {suggestion.reason}</p>}
    </fieldset>
    {treatment === "b-income" && <label className="eindkomst-confirm">
      <input name="confirmed" type="checkbox" required disabled={busy} />
      I verified the recipient is a Danish-resident individual or a Danish sole trader without VAT, the actual amount and dates are correct, and this AM-liable B-income has not been filed.
    </label>}
    <div className="eindkomst-actions">
      <button className="action-primary" disabled={busy || !treatment}>Save review</button>
      <button type="button" className="action-quiet" onClick={onClose} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function FileForm({ ready, batch, busy, onSubmit, onClose }: {
  ready: { row: Row; review: Extract<TaxReview, { treatment: "b-income" }> }[]; batch?: Batch;
  busy: boolean; onSubmit: (data: object) => void; onClose: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState("T");
  const [manual, setManual] = useState(false);
  const paymentIds = batch?.paymentIds ?? selected;
  const first = ready.find(({ row }) => row.id === selected[0]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const cprs = paymentIds.flatMap(id => {
      const cpr = String(values.get(id) ?? "").trim();
      return cpr ? [{ id, cpr }] : [];
    });
    const verified = values.has("verified");
    onSubmit(batch ? { action: "download", batchId: batch.id, verified, cprs } : {
      action: "prepare", paymentIds, mode, verified, reporter: values.get("reporter") || "", cprs,
    });
  }
  return <form className="eindkomst-form" onSubmit={submit} autoComplete="off">
    <fieldset disabled={busy}>
      <legend>{batch ? "Download " + batch.batch + " again" : "Prepare eIndkomst file"}</legend>
      {!batch && <>
        <div className="eindkomst-company">
          <label>File mode<select value={mode} onChange={event => setMode(event.target.value)}><option value="T">Test (T)</option><option value="P">Production (P)</option></select></label>
          <label>Reporter SE (if different from pligt-SE)<input name="reporter" inputMode="numeric" pattern="[0-9]{8}" maxLength={8} /></label>
        </div>
        <p>Choose payments for one reporting SE number, venue and payment month.</p>
        <ul className="eindkomst-rows">
          {ready.map(({ row, review }) => {
            const checked = selected.includes(row.id);
            const blocked = first && (first.review.payer !== review.payer || first.row.venue !== row.venue ||
              first.row.paidOn.slice(0, 7) !== row.paidOn.slice(0, 7) || (!checked && selected.length >= 250));
            return <li key={row.id}><label className="eindkomst-select">
              <input type="checkbox" checked={checked} disabled={Boolean(blocked)} onChange={(event) =>
                setSelected(event.target.checked ? [...selected, row.id] : selected.filter(id => id !== row.id))} />
              <span><strong>{row.name}</strong><span>{displayDate(row.paidOn)} · Pligt-SE {review.payer} · {row.venue}</span></span>
              <strong>{money(row.amount)}</strong>
            </label></li>;
          })}
        </ul>
      </>}
      {!!paymentIds.length && <>
        <label className="eindkomst-confirm">
          <input type="checkbox" checked={manual} onChange={event => setManual(event.target.checked)} />
          Enter verified CPR for this download
        </label>
        {manual && <>
          <p>Leave a field blank to use the protected CPR on the musician record. Entered CPR numbers are used for this file only. Sole traders are filed on their CVR, so leave theirs blank.</p>
          <div className="eindkomst-row-fields">
            {paymentIds.map(id => <label key={id}>{ready.find(({ row }) => row.id === id)?.row.name || "Payment " + (paymentIds.indexOf(id) + 1)}
              <input type="password" inputMode="numeric" name={id} pattern="[0-9]{6}-?[0-9]{4}" maxLength={11} />
            </label>)}
          </div>
        </>}
        <label className="eindkomst-confirm">
          <input type="checkbox" name="verified" required key={JSON.stringify([paymentIds, mode])} />
          I verified the CPR or CVR, reporting numbers, tax treatment and payment details for these records.
        </label>
      </>}
      {!batch && mode === "P" && <p>Preparing a production file reserves the selected payments until you record the TastSelv receipt or withdraw an unused file.</p>}
    </fieldset>
    <div className="eindkomst-actions">
      <button className="action-primary" disabled={busy || !paymentIds.length}>{batch ? "Download original file" : "Download " + (mode === "T" ? "test" : "production") + " file"}</button>
      <button className="action-quiet" type="button" onClick={onClose} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

/** SKAT files, receipts and the review of each payment. The page decides where each piece goes. */
export default function PaymentReporting({ rows, scopedRows, period, venue, limit, refundedPaymentIds, children }: {
  children: (parts: TaxParts) => ReactNode; rows: Row[]; scopedRows: Row[]; period: string; venue: string; limit: number; refundedPaymentIds: ReadonlySet<string>;
}) {
  const [view, setView] = useState<ReportingView>();
  const [editing, setEditing] = useState("");
  const [task, setTask] = useState<Task>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load(signal?: AbortSignal) {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    if (!response.ok) throw Error("Could not load payment reporting. Reload to try again.");
    setView(await response.json());
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch((issue) => {
      if (!controller.signal.aborted) setError(issue.message);
    });
    return () => controller.abort();
  }, []);

  const batches = view?.batches ?? [];
  const active = new Map<string, Batch>();
  for (const batch of batches) {
    if (!batch.discardedAt && batch.receipt?.result !== "rejected")
      for (const id of batch.paymentIds) active.set(id, batch);
  }
  const sources = new Map(rows.map(row => [row.id, row]));
  const ready = scopedRows.flatMap(row => {
    const review = view?.reviews[row.id];
    return row.kind === "Payment" && review?.treatment === "b-income" && !active.has(row.id) && !refundedPaymentIds.has(row.id) ? [{ row, review }] : [];
  });
  const toReview = view ? scopedRows.filter(row => row.kind === "Payment" && !view.reviews[row.id] && !active.has(row.id) && !refundedPaymentIds.has(row.id)).length : 0;
  const shownBatches = batches.filter(batch => batch.month.startsWith(period) && (!venue || batch.venue === venue));
  const selectedBatch = task && "batchId" in task ? batches.find(batch => batch.id === task.batchId) : undefined;

  async function post(data: object, download = false) {
    if (!view || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, revision: view.revision }),
      });
      if (!response.ok) {
        const { error } = await response.json();
        if (response.status === 409) await load();
        throw Error(error || "Could not save reporting details.");
      }
      if (download) {
        const url = URL.createObjectURL(await response.blob());
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] || "eindkomst.csv";
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
        setTask(undefined);
        setNotice("File downloaded. Upload it in TastSelv Erhverv.");
        await load();
      } else {
        setView(await response.json());
        setTask(undefined);
        setEditing("");
        setNotice("Reporting details saved.");
      }
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return children({
    message: <>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </>,
    action: <button type="button" className="calm-primary" disabled={!ready.length || busy || task?.type === "file"} onClick={() => setTask({ type: "file" })}>Prepare upload file</button>,
    note: view ? [`${ready.length} ${ready.length === 1 ? "payment" : "payments"} ready for the file.`, toReview > 0 && `${toReview} to review first, below.`].filter(Boolean).join(" ")
      : error ? "" : "Loading reporting status…",
    form: task?.type === "file" && <FileForm key={period + venue} ready={ready} busy={busy} onSubmit={data => void post(data, true)} onClose={() => setTask(undefined)} />,
    files: shownBatches.length > 0 && <section className="desk-card" aria-labelledby="tax-files">
      <h2 id="tax-files">Files and receipts <span>{shownBatches.length}</span></h2>
      <ul className="eindkomst-rows">
        {shownBatches.map(batch => (
          <li key={batch.id}>
            <strong>{batch.month} · {batchStatus(batch)}</strong>
            <p>{batch.batch} · {batch.paymentIds.length} {batch.paymentIds.length === 1 ? "payment" : "payments"} · Pligt-SE {batch.payer}</p>
            {batch.receipt && <p>Receipt {batch.receipt.reference} · {batch.receipt.date}</p>}
            {batch.receipt?.result === "partial" && <p>Reconcile the affected rows in TastSelv before making corrections.</p>}
            {!batch.receipt && !batch.discardedAt && <div className="eindkomst-actions">
              <button type="button" className="action-quiet" disabled={busy} onClick={() => setTask({ type: "download", batchId: batch.id })}>Download again</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => setTask({ type: "receipt", batchId: batch.id })}>Record receipt</button>
              <button type="button" className="action-quiet" disabled={busy} onClick={() => setTask({ type: "discard", batchId: batch.id })}>Withdraw unused file</button>
            </div>}
            {selectedBatch?.id === batch.id && task?.type === "download" && <FileForm key={batch.id} batch={batch} busy={busy}
              ready={batch.paymentIds.flatMap(id => {
                const row = sources.get(id), review = view?.reviews[id];
                return row && review?.treatment === "b-income" ? [{ row, review }] : [];
              })}
              onSubmit={data => void post(data, true)} onClose={() => setTask(undefined)} />}
            {selectedBatch?.id === batch.id && task?.type === "receipt" && <form className="eindkomst-form" onSubmit={event => {
              event.preventDefault();
              void post({ action: "receipt", batchId: batch.id, receipt: Object.fromEntries(new FormData(event.currentTarget)) });
            }}>
              <fieldset disabled={busy}>
                <legend>TastSelv receipt</legend>
                <div className="eindkomst-row-fields">
                  <label>Result<select name="result" defaultValue="" required><option value="">Choose receipt result</option>
                    {Object.entries(outcome).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
                  <label>Receipt reference<input name="reference" maxLength={64} required /></label>
                  <label>Receipt date<input name="date" type="date" max={today()} defaultValue={today()} required /></label>
                </div>
              </fieldset>
              <div className="eindkomst-actions"><button disabled={busy}>Save receipt</button>
                <button type="button" className="action-quiet" disabled={busy} onClick={() => setTask(undefined)}>Cancel</button></div>
            </form>}
            {selectedBatch?.id === batch.id && task?.type === "discard" && <form className="eindkomst-form" onSubmit={event => {
              event.preventDefault();
              void post({ action: "discard", batchId: batch.id, neverUploaded: new FormData(event.currentTarget).has("neverUploaded") });
            }}>
              <label className="eindkomst-confirm"><input type="checkbox" name="neverUploaded" required />I confirm this file was never uploaded to TastSelv.</label>
              <div className="eindkomst-actions"><button disabled={busy}>Withdraw file</button>
                <button type="button" className="action-quiet" disabled={busy} onClick={() => setTask(undefined)}>Cancel</button></div>
            </form>}
          </li>
        ))}
      </ul>
    </section>,
    entries: !!scopedRows.length && <ul className="honorarium-entries">
      {scopedRows.slice(0, limit).map(row => {
        const review = view?.reviews[row.id], batch = active.get(row.id);
        return <li key={row.id}>
          <div><strong>{row.name || "Recipient needs review"}</strong><span>{playedWith(row)}</span><span>{paidAndPlayed(row)}</span></div>
          <div>
            <strong>{row.kind === "Refund" ? "Refund " + money(row.amount) : money(row.amount)}</strong>
            <span>{row.kind === "Refund" ? (row.originalPaymentId ? "Reconcile against the original filing" : "Original payment needs linking")
              : view ? reviewStatus(review, batch) : "Loading reporting status"}</span>
            {refundedPaymentIds.has(row.id) && <span>Linked refund · reconcile separately in TastSelv</span>}
            {row.kind === "Payment" && view && !batch && <button className="action-quiet payment-reporting-edit" type="button"
              disabled={busy} onClick={() => setEditing(editing === row.id ? "" : row.id)}>{review?.treatment === "filed-elsewhere" ? "Edit receipt" : review ? "Edit review" : "Review payment"}</button>}
          </div>
          {editing === row.id && !batch && <ReviewForm key={row.id} row={row} review={review} busy={busy}
            suggestion={view?.suggestions?.[row.id]} payer={view?.payer}
            onSave={values => void post({ action: "review", paymentId: row.id, review: values })} onClose={() => setEditing("")} />}
        </li>;
      })}
    </ul>,
  });
}
