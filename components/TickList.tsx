"use client";

import type { ReactNode } from "react";

export type TickPerson = { id: string; name: string; locked?: boolean };

/** Names with a tick box: tap a name to pick or leave out that person. */
export function TickList({ legend, people, picked, onChange, disabled = false, extra }: {
  legend: string;
  people: readonly TickPerson[];
  picked: ReadonlySet<string>;
  onChange: (picked: Set<string>) => void;
  disabled?: boolean;
  /** Something to ask about one person, shown under the name. */
  extra?: (person: TickPerson) => ReactNode;
}) {
  return <fieldset className="tick-list">
    <legend>{legend}</legend>
    {people.map((person) => <div key={person.id} className="tick-person">
      <label className="tick-row">
        <span>{person.name}</span>
        <input type="checkbox" checked={picked.has(person.id)} disabled={disabled || person.locked}
          onChange={(event) => {
            const next = new Set(picked);
            if (event.target.checked) next.add(person.id); else next.delete(person.id);
            onChange(next);
          }} />
      </label>
      {extra?.(person)}
    </div>)}
  </fieldset>;
}
