"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { longDate } from "@/lib/basics";
import { BankFields } from "./BankFields";
import { useFieldMessage } from "./FieldMessage";
import { GuestStage } from "./GuestStage";
import { ViewportTheme } from "./ViewportTheme";

type Details = { act: string; date: string; picture: string; venue: string; name?: string };

/** The page a musician opens from the email that asks for a missing bank account. It asks for the account and nothing else. */
export default function BankRequest({ token, request }: { token: string; request: string }) {
  const [details, setDetails] = useState<Details>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const done = useRef<HTMLHeadingElement>(null);
  const { onInvalid, message } = useFieldMessage();
  const endpoint = "/api/bookings/" + encodeURIComponent(token);

  useEffect(() => {
    let active = true;
    fetch(endpoint + "?bank=" + encodeURIComponent(request)).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (active) setDetails(data);
    }).catch((cause) => { if (active) setError((cause as Error).message); });
    return () => { active = false; };
  }, [endpoint, request]);
  useEffect(() => { if (saved) done.current?.focus(); }, [saved]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "bank", request, details: fields }) });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Your bank details could not be saved. Try again.");
      setSaved(true);
      // The link works once, so a reload shows the booking instead of an expired link.
      history.replaceState(history.state, "", location.pathname);
    } catch (cause) { setError((cause as Error).message); } finally { setBusy(false); }
  }

  return <main className="guest-page">
    <ViewportTheme />
    {message}
    <GuestStage picture={details?.picture} label={details?.venue} title={details ? details.act : error ? "We can’t open this page" : "Bank details"}>
      {!details && !error && <p role="status">Opening…</p>}
      {details && <p>{[details.name, longDate(details.date)].filter(Boolean).join(", ")}</p>}
    </GuestStage>
    {error && <div className="guest-notice"><p className="error" role="alert">{error}</p></div>}
    {saved ? <section className="desk-card guest-note">
      <h2 ref={done} tabIndex={-1}>Your bank details are saved</h2>
      <p>{details?.venue || "The venue"} can now pay you. You don’t need to do anything else.</p>
    </section> : details && <form className="guest-form desk-card" onSubmit={(event) => void save(event)} onInvalidCapture={onInvalid}>
      <h2>Where should the money go?</h2>
      <BankFields />
      <button className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save bank details"}</button>
    </form>}
  </main>;
}
