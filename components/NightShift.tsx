"use client";

import { useCallback, useEffect, useState } from "react";
import { today } from "@/lib/model";
import { ColorModeButton } from "./ColorModeButton";
import { ViewportTheme } from "./ViewportTheme";
import { WorkflowHint } from "./WorkflowHint";
import { Brand } from "./WorkspaceChrome";

type Act = {
  id: string;
  act: string;
  musicianCount: number;
  genre: string;
  start: string;
  end: string;
  sets: number | null;
  minutesPerSet: number | null;
  getIn: string;
  soundcheck: "Yes" | "No" | null;
  soundcheckTime: string;
  requests: string;
  notes: string;
  attendance: "unavailable" | "pending" | "performed" | "deviation";
};
type Night = { day: string; bookings: Act[] };
type Attendance =
  | { result: "performed" }
  | { result: "deviation"; note: string };
const status = {
  unavailable: "Check with venue",
  pending: "Attendance pending",
  performed: "Performed as agreed",
  deviation: "Reported to venue",
};
export default function NightShift({ token }: { token: string }) {
  const [night, setNight] = useState<Night>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useCallback(
    async (body?: object) => {
      const response = await fetch(
        "/api/bookings?night=" + encodeURIComponent(token),
        body
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
              cache: "no-store",
            }
          : { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      return data as Night;
    },
    [token],
  );

  useEffect(() => {
    let active = true;
    request()
      .then((data) => {
        if (active) setNight(data);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [request]);

  async function save(id: string, data: Attendance) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setNight(await request({ action: "attendance", id, data }));
      setNotice(
        data.result === "deviation"
          ? "Report sent to the venue. They’ll follow up."
          : "Attendance saved. The venue handles contracts and payments.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="gate-inner booking-workspace night-shift">
      <ViewportTheme />
      <div className="night-brand"><Brand /><ColorModeButton /></div>
      <header className="press-heading">
        <h1>Night overview</h1>
        {night && <p>{night.day.split("-").reverse().join("/")}</p>}
      </header>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="banner" role="status">
          {notice}
        </p>
      )}
      {!night && !error && <p>Opening night overview…</p>}
      {night && !night.bookings.length && <p>No acts scheduled.</p>}
      {night && night.bookings.length > 0 && (
        <WorkflowHint
          title={
            night.day > today()
              ? "Check the schedule"
              : "Confirm each act after it plays"
          }
          detail={
            night.day > today()
              ? "Set times and soundcheck are below. Attendance opens on show day."
              : "Check set times below. After each act, confirm the lineup performed or report a change."
          }
        />
      )}
      {night?.bookings
        .slice()
        .sort(
          (a, b) =>
            (a.start || "99:99").localeCompare(b.start || "99:99") ||
            a.act.localeCompare(b.act),
        )
        .map((act) => (
          <article
            key={act.id}
            className="night-act booking-act-card night-job-card"
          >
            <div className="night-job-head">
              <h2>{act.act}</h2>
              <span className="booking-status">{status[act.attendance]}</span>
            </div>
            <div className="night-job-schedule">
              {act.start ? (
                <>
                  <strong>
                    {act.start}–{act.end}
                    {act.end && act.end < act.start && (
                      <small>Ends next day</small>
                    )}
                  </strong>
                  {act.sets && (
                    <span>
                      {act.sets} × {act.minutesPerSet} min
                    </span>
                  )}
                </>
              ) : (
                <strong>Set time pending</strong>
              )}
            </div>
            <p className="night-job-meta">
              {act.musicianCount}{" "}
              {act.musicianCount === 1 ? "musician" : "musicians"}
              {act.getIn && " · Get-in " + act.getIn}
              {act.soundcheck &&
                " · Soundcheck " +
                  (act.soundcheckTime || act.soundcheck.toLowerCase())}
            </p>
            {(act.genre || act.requests || act.notes) && (
              <details className="night-job-notes">
                <summary>Show notes</summary>
                {act.genre && <p>Genre · {act.genre}</p>}
                {act.requests && <p>Special requests · {act.requests}</p>}
                {act.notes && <p>{act.notes}</p>}
              </details>
            )}
            {act.attendance === "pending" && night.day > today() && (
              <p className="fine">Attendance opens on the performance date.</p>
            )}
            {act.attendance === "pending" && night.day <= today() && (
              <div className="night-job-actions">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void save(act.id, { result: "performed" })}
                >
                  Confirm act performed
                </button>
                <details>
                  <summary>Report a change</summary>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const note = String(
                        new FormData(event.currentTarget).get("note") || "",
                      );
                      void save(act.id, { result: "deviation", note });
                    }}
                  >
                    <label>
                      What changed?
                      <textarea
                        name="note"
                        required
                        maxLength={2000}
                        rows={3}
                      />
                    </label>
                    <button disabled={busy}>Send report to venue</button>
                  </form>
                </details>
              </div>
            )}
          </article>
        ))}
    </main>
  );
}
