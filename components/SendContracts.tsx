"use client";

import { useState } from "react";
import { TickList } from "./TickList";

/** Which musicians get their contract now. Everyone is ticked to begin with. Give it a key per booking and lineup. */
export function SendContracts({ people, busy, onSend }: {
  people: readonly { id: string; name: string }[];
  busy: boolean;
  onSend: (memberIds: string[]) => void;
}) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(people.map((person) => person.id)));
  const chosen = people.filter((person) => picked.has(person.id));
  return <form className="tick-form" onSubmit={(event) => {
    event.preventDefault();
    if (!busy && chosen.length) onSend(chosen.map((person) => person.id));
  }}>
    <TickList legend="Who gets a contract?" people={people} picked={picked} onChange={setPicked} disabled={busy} />
    <button className="calm-primary" disabled={busy || !chosen.length}>
      {busy ? "Sending…" : !chosen.length ? "Tick at least one musician"
        : chosen.length === 1 ? "Send 1 contract" : `Send ${chosen.length} contracts`}
    </button>
  </form>;
}
