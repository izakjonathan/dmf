"use client";

import { money } from "@/lib/basics";
import type { Musician } from "@/lib/model";
import { Amount } from "./CalmMotion";
import { initials } from "./form-parts";
import { SortButtons } from "./SortButtons";

const sorts = [["name", "Name"], ["band", "Band"], ["paid", "Paid out"]] as const;

type Person = Pick<Musician, "id" | "name" | "band" | "email" | "payee" | "residence"> & { deletedAt?: string; cprOnFile?: boolean };

/** Musicians: the list with what each has been paid, and the totals beside it. */
export function CalmMusicians({ rows, paid, missingCpr, busy, sort, descending, onSort, onOpen, deleted }: {
  rows: readonly Person[];
  paid: ReadonlyMap<string, number>;
  missingCpr: (musician: Person) => boolean;
  busy: boolean;
  sort: string;
  descending: boolean;
  onSort: (key: string) => void;
  /** `edit` goes straight to the form, for something that is missing. */
  onOpen: (id: string, edit?: boolean) => void;
  /** The list shows deleted profiles, which can be restored. */
  deleted: boolean;
}) {
  const total = rows.reduce((sum, musician) => sum + (paid.get(musician.id) ?? 0), 0);
  const missing = rows.filter(missingCpr);
  return (
    <div className="contract-split">
      <section className="contract-list people-list desk-card" aria-labelledby="people-title">
        <header>
          <h2 id="people-title">{deleted ? "Deleted" : "All musicians"} <span>{rows.length}</span></h2>
          <SortButtons label="Sort musicians" sorts={sorts} sort={sort} descending={descending} onSort={onSort} />
        </header>
        <ul>
          {rows.map((musician) => <li key={musician.id}><button type="button" className="board-row" disabled={busy} aria-haspopup="dialog" onClick={() => onOpen(musician.id)}>
            <span className="person-mark" aria-hidden="true">{initials(musician.name)}</span>
            <span className="row-what"><strong>{musician.name}</strong><small>{musician.band === musician.name ? "Solo" : musician.band || "Independent"}{musician.email && <span className="person-mail">, {musician.email}</span>}</small></span>
            {missingCpr(musician) ? <span className="desk-pill" data-kind="problem"><span className="calm-shape" data-kind="problem" aria-hidden="true" />CPR missing</span> : <span />}
            <span className="person-paid"><b>{money(paid.get(musician.id) ?? 0)}</b>{deleted ? <small>Restore</small> : <span className="sr-only"> paid out</span>}</span>
          </button></li>)}
        </ul>
      </section>
      <div className="contract-chosen">
        <article className="today-stage side-stage" aria-labelledby="people-total">
          <p className="stage-when desk-glass">Paid out in total</p>
          <div className="stage-panel desk-glass"><div>
            <h2 id="people-total"><Amount value={total} /></h2>
          </div></div>
        </article>
        {!deleted && missing.length > 0 && <section className="contract-people desk-card" aria-labelledby="people-missing">
          <header><h2 id="people-missing">CPR missing <span>{missing.length}</span></h2></header>
          <ul>{missing.map((musician) => <li key={musician.id}><strong>{musician.name}</strong>
            <button type="button" className="desk-soft" disabled={busy} aria-haspopup="dialog" onClick={() => onOpen(musician.id, true)}>Add CPR</button></li>)}</ul>
        </section>}
      </div>
    </div>
  );
}
