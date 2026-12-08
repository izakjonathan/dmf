import type { ReactNode } from "react";

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function ContractCard({ title, date, detail, status, attention, children }: {
  title: string;
  date?: string;
  detail?: string;
  status: string;
  attention?: boolean;
  children?: ReactNode;
}) {
  const stamp = date ? new Date(date + "T00:00:00Z") : null;
  const valid = stamp && Number.isFinite(stamp.getTime());
  return (
    <li className="contract-card">
      <div className="contract-card-copy">
        <h3>{title}</h3>
        <div className="contract-card-meta">
          {valid && <time dateTime={date}>{dateLabel.format(stamp)}</time>}
          {detail && <span>{detail}</span>}
          <span className="contract-card-status" data-attention={attention || undefined}>{status}</span>
        </div>
      </div>
      {children && <div className="contract-card-actions">{children}</div>}
    </li>
  );
}
