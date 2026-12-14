"use client";
import { showTimes } from "@/lib/calendar-view";
import { useWorkspaceHref } from "./WorkspaceSurface";
import { controlCenter } from "@/lib/control-center";
import { money, today } from "@/lib/model";
import type { WorkspaceView } from "@/lib/workspace-view";
import { workspacePath, type WorkspacePage } from "@/lib/workspace-location";
import { WorkspaceIcon } from "./WorkspaceChrome";

const dateLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const shortDate = (date: string) => {
  const day = new Date(date + "T12:00:00Z");
  return Number.isFinite(day.valueOf()) ? dateLabel.format(day) : "Date pending";
};

export default function ControlCenter({ snapshot, paid, onNavigate }: {
  snapshot: WorkspaceView;
  paid: number;
  onNavigate: (page: WorkspacePage) => void;
}) {
  const href = useWorkspaceHref();
  const day = today();
  const status = controlCenter(snapshot.bookings, day);

  return <section className="control-center" aria-label="Venue control center">
    <div className="control-tiles">
      <article className="control-next">
        <p>{status.today.length ? "Today’s calendar" : "Next on the calendar"}</p>
        <h2>{status.today.length ? `${status.today.length} ${status.today.length === 1 ? "act" : "acts"} today`
          : status.next ? shortDate(status.next.date) : "No shows scheduled"}</h2>
        {status.next && <span>{[showTimes(status.next)?.start, status.next.act].filter(Boolean).join(" · ")}</span>}
        <a href={href(workspacePath("Calendar"))} className="control-link" onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onNavigate("Calendar");
        }}>Open Calendar <WorkspaceIcon name="arrow" /></a>
      </article>
      <article className="control-month">
        <p>Net paid this month</p>
        <h2>{money(paid)}</h2>
        <a href={href(workspacePath("Reports"))} className="control-link" onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onNavigate("Reports");
        }}>Payment totals <WorkspaceIcon name="arrow" /></a>
      </article>
    </div>

    <section className="control-section" aria-labelledby="control-actions">
      <header>
        <h2 id="control-actions">Needs your attention <span>{status.nextActions.length}</span></h2>
        <a href={href(workspacePath("Bookings"))} className="action-quiet" onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onNavigate("Bookings");
        }}>All bookings <WorkspaceIcon name="arrow" /></a>
      </header>
      {status.priority.length ? <ul>
        {status.priority.map((item) => <li key={item.booking.id}>
          <a href={href(item.href)} className="control-row">
            <span><strong>{item.booking.act}</strong><small>{shortDate(item.booking.date)} · {item.title}</small></span>
            <span>{item.cta}<WorkspaceIcon name="arrow" /></span>
          </a>
        </li>)}
      </ul> : <p>No venue action is due in the current booking workflow.</p>}
      {status.waiting > 0 && <p>{status.waiting} {status.waiting === 1 ? "booking is" : "bookings are"} waiting on a reply or the show date.</p>}
    </section>

    <section className="control-section" aria-labelledby="control-exports">
      <header><h2 id="control-exports">Reporting & exports</h2></header>
      <ul>
        {([
          { page: "Reports", title: "Payment totals", description: "Filter by musician or act and download grouped totals." },
          { page: "Tax reporting", title: "Honorarium review & eIndkomst", description: "Review paid honoraria or prepare a supported upload file." },
        ] as const).map(({ page, title, description }) => <li key={page}>
          <a className="control-row" href={href(workspacePath(page))} onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault(); onNavigate(page);
          }}><span><strong>{title}</strong><small>{description}</small></span><WorkspaceIcon name="arrow" /></a>
        </li>)}
      </ul>
    </section>
  </section>;
}
