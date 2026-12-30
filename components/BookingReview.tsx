"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  money,
  type ArtistPerformance,
  type ContractOffer,
  type SignedContract,
} from "@/lib/model";
import { ContractConditions, ContractTerms } from "./Contract";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";
import { SendContracts } from "./SendContracts";
import { fullDay, isDay, longDayYear, noon } from "@/lib/day-format";
import { request } from "@/lib/request";

const showDate = (value: string, format: Intl.DateTimeFormat) =>
  isDay(value) ? format.format(noon(value)) : value;

type Review = {
  act: string;
  date: string;
  performance: ArtistPerformance;
  organizer: { legalName: string; address: string; cvr: string };
  fee: number;
  dueOn: string;
  returnBy: string;
  members: Array<{ id: string; name: string; email: string; method: string }>;
  template: { url: string };
  review: string;
  countersign?: boolean;
  companyFirst?: boolean;
  terms?: Array<
    Pick<
      SignedContract,
      "performer" | "performerSigner" | "performerSignedAt"
    > & { offer: ContractOffer }
  >;
};

export default function BookingReview({
  id, onSigned,
}: {
  id: string;
  onSigned?: () => void;
}) {
  const [review, setReview] = useState<Review>();
  const [message, setMessage] = useState("");
  const [picture, setPicture] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Signed, and the contracts can now go to the musicians. */
  const [sending, setSending] = useState<"ready" | "sent">();
  /** How many contracts have been sent from this page. */
  const [waitingFor, setWaitingFor] = useState(0);
  const [people, setPeople] = useState<Review["members"]>([]);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setError("");
      setReview(undefined);
      try {
        const response = await fetch(
          "/api/booking-approval?id=" + encodeURIComponent(id),
          { signal },
        );
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        setPicture(result.picture);
        if (result.signed)
          setMessage(
            "The venue signature is already recorded. Open the booking to check the musicians’ signatures.",
          );
        else setReview(result);
      } catch (error) {
        if (!signal?.aborted) setError((error as Error).message);
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [id],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function sign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!review || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/booking-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sign",
          id,
          timestamp: Date.now(),
          review: review.review,
          signer: fields.get("signer"),
          accepted: fields.get("accepted") === "on",
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) setReview(undefined);
        throw Error(result.error);
      }
      setMessage(result.message);
      if (review.companyFirst && !review.countersign) { setPeople(review.members); setSending("ready"); }
      onSigned?.();
      setReview(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendContracts(memberIds: string[]) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/bookings", { action: "sendContracts", id, data: { memberIds } });
      setSending("sent");
      setWaitingFor((count) => count + memberIds.length);
      const later = people.filter((member) => !memberIds.includes(member.id));
      setPeople(later);
      setMessage((memberIds.length === 1 ? "The contract is on its way." : "The contracts are on their way to the musicians.") +
        " You can follow the signatures on the booking." +
        (later.length ? ` Not sent yet: ${later.map((member) => member.name).join(", ")}.` : ""));
      onSigned?.();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="calm-page sign-page" aria-labelledby="approval-heading">
      <header className="calm-head">
        <div>
          <h1 id="approval-heading">{sending === "ready" ? "Send the contracts" : sending === "sent" ? "Contracts sent" : message ? "Signed" : review?.countersign ? "Countersign" : "Review and sign"}</h1>
        </div>
        <a className="desk-soft" href={"/?booking=" + encodeURIComponent(id)}>Back to booking</a>
      </header>
      {error && <div className="error sign-error" role="alert">
        <p>{error}</p>
        {!review && !message && <button type="button" className="desk-soft" onClick={() => void load()} disabled={busy}>Load latest terms</button>}
      </div>}
      {!review && (message || !error) && <div className={sending && people.length ? "sign-split" : undefined}><article className="today-stage sign-done">
        <BandPicture picture={picture} />
        <StageGlass picture={picture} className="stage-panel">
          <div role="status"><h2>{sending === "sent" ? waitingFor === 1 ? "Now waiting for 1 signature" : `Now waiting for ${waitingFor} signatures` : message ? "Signed" : "Loading booking…"}</h2>{message && <p>{message}</p>}</div>
          {message && <div className="stage-actions">
            <a className={sending === "ready" ? "desk-soft" : "button action-primary"} href={"/?booking=" + encodeURIComponent(id)}>Open booking</a>
          </div>}
        </StageGlass>
      </article>
      {sending && people.length > 0 && <section className="sign-send desk-card">
        <SendContracts key={people.map((member) => member.id).join()} people={people} busy={busy} onSend={(memberIds) => void sendContracts(memberIds)} />
      </section>}</div>}
      {review && <div className="sign-split">
        <div className="sign-terms">
          <article className="today-stage" aria-labelledby="sign-act">
            <BandPicture picture={picture} />
            <StageGlass picture={picture} className="stage-when">{showDate(review.date, longDayYear)}</StageGlass>
            <StageGlass picture={picture} className="stage-panel"><div>
              <h2 id="sign-act">{review.act}</h2>
              <p>On stage {review.performance.start} to {review.performance.end}, {review.performance.sets} × {review.performance.minutesPerSet} min{review.performance.genre && `, ${review.performance.genre}`}</p>
            </div></StageGlass>
          </article>
          <dl className="sign-facts">
            <div className="desk-card"><dt>Fee per musician</dt><dd>{money(review.fee)}</dd></div>
            <div className="sign-total"><dt>Total for {review.members.length} {review.members.length === 1 ? "musician" : "musicians"}</dt><dd>{money(review.fee * review.members.length)}</dd></div>
            <div className="desk-card"><dt>Payment due</dt><dd>{showDate(review.dueOn, fullDay)}</dd></div>
            <div className="desk-card"><dt>Musicians sign by</dt><dd>{showDate(review.returnBy, fullDay)}</dd></div>
          </dl>
          {review.performance.requests && <section className="sign-card desk-card" aria-labelledby="sign-requests">
            <h2 id="sign-requests">Requests</h2><p>{review.performance.requests}</p>
          </section>}
          <section className="sign-card desk-card" aria-labelledby="sign-musicians">
            <h2 id="sign-musicians">Musicians <span>{review.members.length}</span></h2>
            <ul>{review.members.map((member) => <li key={member.id}><strong>{member.name}</strong><span>{member.email}</span><span>{member.method}</span></li>)}</ul>
          </section>
          {review.terms?.map((contract) => (
            <details className="sign-more desk-card" key={contract.performer.email}>
              <summary>{contract.performer.name}<span>Signed {showDate(contract.performerSignedAt.slice(0, 10), fullDay)}</span></summary>
              <div>
                <ContractTerms offer={contract.offer} />
                <p>{contract.performer.address} · {contract.performer.email}</p>
                <p>Signed by {contract.performerSigner}</p>
              </div>
            </details>
          ))}
          {!review.template.url && <details className="sign-more desk-card">
            <summary>Contract conditions<span>Read all</span></summary>
            <div><ContractConditions /></div>
          </details>}
        </div>
        <form className="sign-form desk-card" onSubmit={(event) => void sign(event)}>
          <div>
            <h2>Sign for {review.organizer.legalName}</h2>
            <p>CVR {review.organizer.cvr}<br />{review.organizer.address}</p>
          </div>
          {review.template.url && <a className="desk-soft" href={review.template.url} target="_blank" rel="noreferrer">Read the DMF standard contract</a>}
          <label>Your full name
            <input name="signer" autoComplete="name" required minLength={2} maxLength={300} />
          </label>
          <label className="sign-accept">
            <input type="checkbox" name="accepted" required /><span>I confirm these terms and sign on behalf of the venue.</span>
          </label>
          <button type="submit" className="calm-primary" disabled={busy}>
            {busy ? "Saving signature…" : review.countersign ? "Countersign and send signed copies"
              : review.companyFirst ? "Sign for the venue" : "Confirm, sign and email musicians"}
          </button>
          {review.companyFirst && <p>After you sign, tick who gets a contract and send. Only musicians who played are paid.</p>}
        </form>
      </div>}
    </section>
  );
}
