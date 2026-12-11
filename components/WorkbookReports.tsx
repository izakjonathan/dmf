"use client";
import { useEffect, useState } from "react";
import { workbookReports } from "@/lib/workbook-report-options";

type Archive = { year: string; years: string[]; honoraria: number; concerts: number };

const endpoint = "/api/workspace-reporting";

export default function WorkbookReports() {
  const [archive, setArchive] = useState<Archive | null>();
  const [year, setYear] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
      if (response.status === 404) {
        setArchive(null);
        return;
      }
      if (!response.ok) throw new Error();
      const { archive } = await response.json() as { archive: Archive | null };
      setArchive(archive);
      if (archive) setYear(archive.year);
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, []);

  if (archive === null || (!archive && !error)) return null;

  return (
    <section className="desk-portal-card desk-authority-reports" aria-labelledby="desk-workbook-reports-title">
      <header>
        <div>
          <h2 id="desk-workbook-reports-title">Historical reports</h2>
          {archive && <p>{archive.honoraria} honorarium records · {archive.concerts} concerts</p>}
        </div>
        {archive && (
          <label className="desk-workbook-year">
            Reporting year
            <select value={year} onChange={(event) => setYear(event.target.value)}>
              {archive.years.map((year) => <option key={year}>{year}</option>)}
            </select>
          </label>
        )}
      </header>
      {archive ? <>
        <p className="desk-workbook-note">These CSVs use the records imported from the reporting workbook at migration. The clip summary and accountant ledger cover the entire archive.</p>
        <ul className="desk-workbook-list">
          {Object.entries(workbookReports).map(([report, { label, byYear }]) => (
            <li key={report}>
              <a href={endpoint + "?" + new URLSearchParams(byYear ? { report, year } : { report })} download>
                <span>{label}</span><small>CSV ↓</small>
              </a>
            </li>
          ))}
        </ul>
      </> : <p className="desk-workbook-note" role="status">Historical reports couldn’t load. Reload the page to try again.</p>}
    </section>
  );
}
