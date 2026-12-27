import { Fragment, type ReactNode } from "react";
import { money } from "@/lib/model";

/** What the Tax reporting page is put together from, with or without a database. */
export type TaxParts = {
  /** The main button. */
  action: ReactNode;
  /** One line under it: how far the payments in the selection are. */
  note: ReactNode;
  /** The form the button opens. */
  form: ReactNode;
  message?: ReactNode;
  /** Files already prepared, and their receipts. */
  files?: ReactNode;
  entries: ReactNode;
};

type Row = { name: string; band?: string; venue?: string; paidOn: string; performedOn?: string };

export const displayDate = (date?: string) => date && /^\d{4}-\d\d-\d\d$/.test(date) ? date.split("-").reverse().join(".") : date || "not recorded";
export const paidAndPlayed = (row: Row) => `Paid\u00a0${displayDate(row.paidOn)}, played\u00a0${displayDate(row.performedOn)}`;
/** The band, and the venue when it is not the usual one. A solo artist is their own band, so the name is not said twice. */
const playedWith = (row: Row, usual?: string) => [row.band !== row.name && row.band, row.venue !== usual && (row.venue || "Venue not recorded")].filter(Boolean).join(", ");

const monthYear = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** The payments a month at a time, the latest first. */
export function TaxEntries<T extends Row & { id: string; kind: "Payment" | "Refund"; amount: number }>({ rows, limit, children }: {
  rows: readonly T[]; limit: number;
  /** The right side of a row, under the amount, and what opens below the row. */
  children: (row: T) => { side?: ReactNode; below?: ReactNode };
}) {
  // The venue most of them were played at is said once, above the list.
  const venues = new Map<string, number>();
  for (const { venue } of rows) if (venue) venues.set(venue, (venues.get(venue) ?? 0) + 1);
  const usual = [...venues].sort(([, a], [, b]) => b - a)[0]?.[0];
  const latest = rows.toSorted((a, b) => b.paidOn.localeCompare(a.paidOn));
  const months = new Map<string, T[]>();
  for (const row of latest.slice(0, limit)) months.set(row.paidOn.slice(0, 7), [...(months.get(row.paidOn.slice(0, 7)) ?? []), row]);
  return <>{usual && <p className="honorarium-fine">Played at {usual}{rows.some((row) => row.venue !== usual) && ", unless the row says otherwise"}.</p>}{[...months].map(([month, items]) => <Fragment key={month}>
    <h3 className="tax-month" id={"tax-month-" + month}>{monthYear.format(new Date(month + "-15T12:00:00Z"))}</h3>
    <ul className="honorarium-entries" aria-labelledby={"tax-month-" + month}>{items.map((row) => {
      const { side, below } = children(row), where = playedWith(row, usual);
      return <li key={row.id}>
        <div><strong>{row.name || "Recipient needs review"}</strong>{where && <span>{where}</span>}<span>{paidAndPlayed(row)}</span></div>
        <div><strong>{row.kind === "Refund" ? "Refund " + money(row.amount) : money(row.amount)}</strong>{side}</div>
        {below}
      </li>;
    })}</ul>
  </Fragment>)}</>;
}
