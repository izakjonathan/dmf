"use client";

import type { WorkspaceView } from "@/lib/workspace-view";
import { Reports } from "./ControlReports";
import CopenhagenReports from "./CopenhagenReports";
import { NightsReport } from "./NightResult";
import WorkbookReports from "./WorkbookReports";
import { outArrow } from "./WorkspaceChrome";

/** Everything on Reports. It arrives as one part, so nothing on the page is pushed down by what comes after it. */
export function ReportsPage({ snapshot, wide, month }: { snapshot: WorkspaceView; wide: boolean; month: string }) {
  const { workspace, bookings, database } = snapshot;
  return <>
    {wide && <NightsReport key={month} revision={workspace.revision} initialMonth={month} bookings={bookings} />}
    <Reports workspace={workspace} />
    {database ? <>
      <CopenhagenReports years={bookings.map((booking) => booking.date.slice(0, 4))} />
      <WorkbookReports />
    </> : <section className="desk-portal-card desk-authority-reports" aria-labelledby="desk-authority-title">
      <header><div><h2 id="desk-authority-title">Copenhagen honorarium support</h2></div></header>
      <a href="https://www.kk.dk/brug-byen/kultur-og-projektstoette/musik/soeg-tilskud-til-musikeres-loen-honorarstoette" target="_blank" rel="noreferrer" className="desk-soft">Get the workbooks {outArrow}</a>
    </section>}
  </>;
}
