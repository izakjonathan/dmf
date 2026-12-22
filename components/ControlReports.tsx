"use client";
import { Field } from "./ControlForms";
import { StageArt } from "./StageArt";
import { useState } from "react";
import { isoWeek, money, net, type ClientWorkspace } from "@/lib/model";

import { paymentTotalsCsv } from "@/lib/control-center";
import { workspacePath } from "@/lib/workspace-location";
import { useWorkspaceHref } from "./WorkspaceSurface";

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export function Reports({ workspace, control, onTaxReporting }: { workspace: ClientWorkspace; control?: boolean; onTaxReporting: () => void }) {
  const href = useWorkspaceHref();
  const [period, setPeriod] = useState<"month" | "week" | "year">("month");
  const [musician, setMusician] = useState("");
  const [band, setBand] = useState("");
  const selected = workspace.payments.filter(
    (p) =>
      !p.voidReason &&
      (!musician || p.musicianId === musician) &&
      (!band || p.band === band),
  );
  const totals = new Map<string, number>();
  for (const p of selected) {
    const group =
      period === "week"
        ? isoWeek(p.paidOn)
        : p.paidOn.slice(0, period === "month" ? 7 : 4);
    totals.set(group, (totals.get(group) || 0) + net(p));
  }
  const netPaid = selected.reduce((sum, p) => sum + net(p), 0);
  const chosen = [...workspace.musicians, ...workspace.deletedMusicians].find((m) => m.id === musician)?.name;
  return (
    <section className="report-page" aria-label="Payment totals">
      <div className="report-tools">
      <div className="filters">
        <Field label="Group by">
          <select aria-label="Group by" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
            <option value="week">Week</option>
            <option value="month">Month</option>
            <option value="year">Year</option>
          </select>
        </Field>
        <Field label="Musician">
          <select
            value={musician}
            onChange={(e) => setMusician(e.target.value)}
          >
            <option value="">All musicians</option>
            {[...workspace.musicians, ...workspace.deletedMusicians].map(
              (m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.deletedAt ? " (deleted)" : ""}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label="Band">
          <select value={band} onChange={(e) => setBand(e.target.value)}>
            <option value="">All bands</option>
            {[...new Set(workspace.payments.map((p) => p.band).filter(Boolean))]
              .sort()
              .map((b) => (
                <option key={b}>{b}</option>
              ))}
          </select>
        </Field>
      </div>
        <button type="button" className="button secondary" disabled={!totals.size} onClick={() => {
          const url = URL.createObjectURL(new Blob([paymentTotalsCsv(period, totals)], { type: "text/csv;charset=utf-8" }));
          const a = document.createElement("a");
          a.href = url; a.download = "stagebook-payment-totals-" + period + ".csv"; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }}>Download totals CSV</button>
        <a className="button secondary" href={href(workspacePath("Tax reporting"))} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          event.preventDefault();
          onTaxReporting();
        }}>Tax reporting</a>
      </div>
      {control ? <article className="today-stage side-stage" aria-labelledby="report-net">
        <StageArt scene="bars" />
        <p className="stage-when desk-glass">Net paid</p>
        <div className="stage-panel desk-glass"><div>
          <h2 id="report-net">{money(netPaid)}</h2>
          <p>{[chosen || "All musicians", band || "all bands"].join(", ")}</p>
        </div></div>
      </article> : <div className="report-total">
        <span>Net paid</span><strong>{money(netPaid)}</strong>
      </div>}
      <section className="report-rows" aria-labelledby="report-periods">
      <h2 id="report-periods">By {period}</h2>
      {totals.size ? (
        <table>
          <thead>
            <tr>
              <th>Period</th>
              <th>Net paid</th>
            </tr>
          </thead>
          <tbody>
            {[...totals]
              .sort(([a], [b]) => b.localeCompare(a))
              .map(([label, value]) => (
                <tr key={label}>
                  <td>{period === "month" ? monthYear.format(new Date(label + "-15T12:00:00Z")) : label}</td>
                  <td>{money(value)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <p>No payments match these filters.</p>
      )}
      </section>
    </section>
  );
}
