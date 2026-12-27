import type { ReactNode } from "react";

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
/** The band and the venue. A solo artist is their own band, so the name is not said twice. */
export const playedWith = (row: Row) => [row.band !== row.name && row.band, row.venue].filter(Boolean).join(", ") || "Venue not recorded";
