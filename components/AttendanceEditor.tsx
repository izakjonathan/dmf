"use client";

import { useState } from "react";
import { TickList } from "./TickList";

type Attendance = "played" | "absent" | "issue";
export type AttendanceInput = {
  by: string;
  note: string;
  members: { id: string; status: Attendance | null }[];
};
type Act = {
  expectedMembers: number;
  members: {
    id: string;
    name: string;
    attendance?: Attendance;
    attendanceLocked?: boolean;
    paymentId?: string;
  }[];
  attendanceNote?: string;
};

const reasons = [["absent", "Did not play"], ["issue", "Problem with the performance"]] as const;

/** Who played with one act. Everyone starts ticked, or as it was recorded; take the tick off whoever did not play. */
export function AttendanceEditor({ booking, busy, by, onSave }: {
  booking: Act;
  busy: boolean;
  by: string;
  onSave: (data: AttendanceInput) => void;
}) {
  const members = booking.members.map((member) => ({ ...member, locked: Boolean(member.attendanceLocked || member.paymentId) }));
  const [status, setStatus] = useState<ReadonlyMap<string, Attendance>>(() =>
    new Map(members.map((member) => [member.id, member.attendance ?? "played"])));
  const of = (id: string) => status.get(id) ?? "played";
  const playing = members.filter((member) => of(member.id) === "played");
  const missing = members.length !== booking.expectedMembers;
  const exceptions = missing || playing.length !== members.length;
  const count = members.length === 1 ? "1 musician" : `${members.length} musicians`;

  return <form className="tick-form" onSubmit={(event) => {
    event.preventDefault();
    onSave({
      by,
      note: exceptions || booking.attendanceNote ? String(new FormData(event.currentTarget).get("note") ?? "") : "",
      members: members.map((member) => ({ id: member.id, status: member.locked ? member.attendance ?? null : of(member.id) })),
    });
  }}>
    {members.length > 0 && <TickList legend="Who played?" people={members} disabled={busy}
      picked={new Set(playing.map((member) => member.id))}
      onChange={(picked) => setStatus(new Map(members.map((member) =>
        [member.id, picked.has(member.id) ? "played" : of(member.id) === "played" ? "absent" : of(member.id)])))}
      extra={(person) => of(person.id) !== "played" && <div className="tick-why" role="group" aria-label={`What happened with ${person.name}?`}>
        {reasons.map(([value, label]) => <button key={value} type="button" aria-pressed={of(person.id) === value} disabled={busy || person.locked}
          onClick={() => setStatus(new Map(status).set(person.id, value))}>{label}</button>)}
      </div>} />}
    {(exceptions || booking.attendanceNote) && <label className="tick-note">
      {missing ? `${members.length ? `Only ${members.length} of ${booking.expectedMembers}` : "Nobody"} registered. Who else played?` : "What happened?"}
      <textarea name="note" required={exceptions} maxLength={2000} rows={2} defaultValue={booking.attendanceNote} disabled={busy} />
    </label>}
    <button className="calm-primary" disabled={busy || by.trim().length < 2}>
      {busy ? "Saving…" : !members.length ? "Save attendance"
        : playing.length === members.length ? `Confirm ${count} played` : `Confirm ${playing.length} of ${members.length} played`}
    </button>
  </form>;
}
