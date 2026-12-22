"use client";

import { money, type Musician } from "@/lib/model";
import { initials } from "./ControlForms";
import { StageArt } from "./StageArt";

const sorts = [["name", "Name"], ["band", "Band"], ["paid", "Paid out"]] as const;

type Person = Pick<Musician, "id" | "name" | "band" | "email"> & { deletedAt?: string };

/** Musicians: the list with what each has been paid, and the totals beside it. */
export function CalmMusicians<T extends Person>({ rows, paid, missingCpr, busy, sort, descending, onSort, onOpen, deleted }: {
  rows: readonly T[];
  paid: ReadonlyMap<string, number>;
  missingCpr: (musician: T) => boolean;
  busy: boolean;
  sort: string;
  descending: boolean;
  onSort: (key: string) => void;
  onOpen: (id: string) => void;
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
          <div className="contract-sort" role="group" aria-label="Sort musicians">
            {sorts.map(([key, label]) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => onSort(key)}>
              {label}{sort === key && <><span aria-hidden="true">{descending ? " ↓" : " ↑"}</span><span className="sr-only">{descending ? ", descending" : ", ascending"}</span></>}</button>)}
          </div>
        </header>
        <ul>
          {rows.map((musician) => <li key={musician.id}><button type="button" className="board-row" disabled={busy} aria-haspopup="dialog" onClick={() => onOpen(musician.id)}>
            <span className="person-mark" aria-hidden="true">{initials(musician.name)}</span>
            <span className="row-what"><strong>{musician.name}</strong><small>{[musician.band || "Independent", musician.email].filter(Boolean).join(", ")}</small></span>
            {missingCpr(musician) ? <span className="desk-pill" data-kind="problem"><span className="calm-shape" data-kind="problem" aria-hidden="true" />CPR missing</span> : <span />}
            <span className="person-paid"><b>{money(paid.get(musician.id) ?? 0)}</b><small>{deleted ? "Restore" : "paid out"}</small></span>
          </button></li>)}
        </ul>
      </section>
      <div className="contract-chosen">
        <article className="today-stage side-stage" aria-labelledby="people-total">
          <StageArt scene="people" />
          <p className="stage-when desk-glass">{rows.length} {rows.length === 1 ? "musician" : "musicians"}</p>
          <div className="stage-panel desk-glass"><div>
            <h2 id="people-total">{money(total)}</h2>
            <p>Paid out in total</p>
          </div></div>
        </article>
        {!deleted && <section className="contract-people desk-card" aria-labelledby="people-missing">
          <header><h2 id="people-missing">CPR missing <span>{missing.length}</span></h2></header>
          {missing.length ? <ul>{missing.map((musician) => <li key={musician.id}><strong>{musician.name}</strong>
            <button type="button" className="desk-soft" disabled={busy} aria-haspopup="dialog" onClick={() => onOpen(musician.id)}>Add CPR</button></li>)}</ul>
            : <p className="today-none">No CPR numbers are missing.</p>}
        </section>}
      </div>
    </div>
  );
}
