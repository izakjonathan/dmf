"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { CalendarCard } from "@/lib/calendar-view";
import type { StaffCalendarResponse } from "@/lib/staff-calendar";
import { CalendarDialog, CalendarSurface } from "./BookingCalendar";
import { ViewportTheme } from "./ViewportTheme";

type Result = { result: "performed" } | { result: "deviation"; note: string };

export default function StaffCalendar({ token }: { token: string }) {
  const [calendar, setCalendar] = useState<StaffCalendarResponse>();
  const [error, setError] = useState("");
  const request = useCallback(async (body?: object) => {
    const response = await fetch("/api/bookings?night=" + encodeURIComponent(token), {
      cache: "no-store",
      ...(body && {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Could not open the staff calendar.");
    return data as StaffCalendarResponse;
  }, [token]);

  useEffect(() => {
    let active = true;
    request().then((data) => {
      if (active) setCalendar(data);
    }).catch((failure: Error) => {
      if (active) setError(failure.message);
    });
    return () => { active = false; };
  }, [request]);

  const bookings = calendar?.bookings.map((act) => ({
    ...act,
    date: calendar.day,
    expectedMembers: act.musicianCount,
    members: [],
    performance: {
      start: act.start, end: act.end, getIn: act.getIn,
      soundcheck: act.soundcheck, soundcheckTime: act.soundcheckTime,
      sets: act.sets, minutesPerSet: act.minutesPerSet,
      genre: act.genre, requests: act.requests, technicalNotes: act.notes,
    },
  } satisfies CalendarCard & typeof act));

  return (
    <div className="workspace-shell staff-calendar">
      <ViewportTheme />
      <main className="main">
        <section className="content">
          {error && <p className="error" role="alert">{error}</p>}
          {!calendar && !error && <p role="status">Opening staff calendar…</p>}
          {calendar && bookings && <CalendarSurface bookings={bookings}
            getAction={(act, date) => ({
              title: "Confirm performance",
              reason: act.date > date || act.attendance !== "pending" ? "Unavailable" : "",
              attendanceLabel: {
                unavailable: "Check with venue",
                pending: "Not recorded",
                performed: "Performance recorded",
                deviation: "Change reported",
              }[act.attendance],
            })}
            renderConfirmation={(act, date, close, done) => <StaffConfirmation key={act.id}
              act={act.act} employee={calendar.employee} ready={act.lineupReady}
              canRecord={act.date <= date && act.attendance === "pending"}
              onClose={close} onSave={async (data) => {
                setCalendar(await request({ action: "attendance", id: act.id, data }));
                done(data.result === "deviation" ? "Change recorded for the venue to review." : "Performance recorded for " + act.act + ".");
              }} />}
          />}
        </section>
      </main>
    </div>
  );
}

function StaffConfirmation({ act, employee, ready, canRecord, onSave, onClose }: {
  act: string;
  employee: string;
  ready: boolean;
  canRecord: boolean;
  onSave: (data: Result) => Promise<void>;
  onClose: () => void;
}) {
  const submitting = useRef(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const report = editing || !ready;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !canRecord) return;
    const note = report ? String(new FormData(event.currentTarget).get("note") || "").trim() : "";
    if (report && !note) {
      setError("Describe what changed.");
      return;
    }
    submitting.current = true;
    setError("");
    setBusy(true);
    try {
      await onSave(report ? { result: "deviation", note } : { result: "performed" });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <CalendarDialog title={report ? "Record a change" : "Confirm performance"}
    act={act} error={error} busy={busy} onClose={onClose}>
    {!canRecord ? <p>Attendance is no longer available for this act.</p> : <>
      <p className="fine staff-calendar-attribution">Recording as <strong>{employee}</strong></p>
      {!ready && <p className="fine">The lineup is incomplete. Tell the venue who played and what changed.</p>}
      <form className="calendar-confirm-form" onSubmit={(event) => { void submit(event); }}>
        {report && <label>What changed?
          <textarea name="note" rows={3} maxLength={2000} required disabled={busy} />
        </label>}
        <div className="calendar-dialog-actions">
          <button type="submit" className="action-primary" disabled={busy}>
            {busy ? "Saving…" : report ? "Save change" : "Confirm performance"}
          </button>
          {ready && <button type="button" className="action-quiet" disabled={busy} onClick={() => {
            setError("");
            setEditing(!report);
          }}>{report ? "Confirm as planned instead" : "Record a change"}</button>}
        </div>
      </form>
    </>}
  </CalendarDialog>;
}
