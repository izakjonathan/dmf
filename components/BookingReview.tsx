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

const longDate = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const showDate = (value: string, format: Intl.DateTimeFormat) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? format.format(new Date(value + "T12:00:00Z")) : value;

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
  id, onSigned, calm = false,
}: {
  id: string;
  /** The Control center layout: the terms on the left, the signature beside them. */
  calm?: boolean;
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
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sendContracts", id, data: { memberIds } }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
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

  if (calm) return (
    <section className="calm-page sign-page" aria-labelledby="approval-heading">
      <header className="calm-head">
        <div>
          <h1 id="approval-heading">{sending === "ready" ? "Send the contracts" : sending === "sent" ? "Contracts sent" : message ? "Signed" : review?.countersign ? "Countersign" : "Review and sign"}</h1>
          {!message && <p>{review?.countersign ? "Who played is recorded. Check the terms, then countersign." : review?.companyFirst ? "Step 1 of 2. Check the terms, then sign for the venue." : "Check the terms, then sign for the venue."}</p>}
          {sending === "ready" && <p>Step 2 of 2. Choose who gets a contract, then send.</p>}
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
            <StageGlass picture={picture} className="stage-when">{showDate(review.date, longDate)}</StageGlass>
            <StageGlass picture={picture} className="stage-panel"><div>
              <h2 id="sign-act">{review.act}</h2>
              <p>On stage {review.performance.start} to {review.performance.end}, {review.performance.sets} × {review.performance.minutesPerSet} min{review.performance.genre && `, ${review.performance.genre}`}</p>
            </div></StageGlass>
          </article>
          <dl className="sign-facts">
            <div className="desk-card"><dt>Fee per musician</dt><dd>{money(review.fee)}</dd></div>
            <div className="sign-total"><dt>Total for {review.members.length} {review.members.length === 1 ? "musician" : "musicians"}</dt><dd>{money(review.fee * review.members.length)}</dd></div>
            <div className="desk-card"><dt>Payment due</dt><dd>{showDate(review.dueOn, shortDate)}</dd></div>
            <div className="desk-card"><dt>Musicians sign by</dt><dd>{showDate(review.returnBy, shortDate)}</dd></div>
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
              <summary>{contract.performer.name}<span>Signed {showDate(contract.performerSignedAt.slice(0, 10), shortDate)}</span></summary>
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

  return (
    <section className="booking-form contract-review" aria-labelledby="approval-heading">
      <a href={"/?booking=" + encodeURIComponent(id)}>Back to booking</a>
      <h2 id="approval-heading">
        {review?.countersign
          ? "Countersign completed performance"
          : "Review booking contracts"}
      </h2>
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="error" role="alert">
          {error}{" "}
          {!review && (
            <button
              className="link"
              onClick={() => void load()}
              disabled={busy}
            >
              Load latest terms
            </button>
          )}
        </p>
      )}
      {!review && !message && !error && <p role="status">Loading booking…</p>}
      {review && (
        <form onSubmit={(event) => void sign(event)}>
          <header className="contract-review-heading">
            <h3>{review.act}</h3>
            <p>{review.date}</p>
          </header>
          <section className="contract-review-block" aria-label="Performance and fees">
            <h4>Performance and fees</h4>
            <dl className="contract-review-facts">
              <div><dt>On stage</dt><dd>{review.performance.start}–{review.performance.end} · {review.performance.sets} × {review.performance.minutesPerSet} min</dd></div>
              {review.performance.genre && <div><dt>Genre</dt><dd>{review.performance.genre}</dd></div>}
              <div><dt>Fee per musician</dt><dd>{money(review.fee)}</dd></div>
              <div><dt>Total</dt><dd>{money(review.fee * review.members.length)}</dd></div>
              <div><dt>Payment due</dt><dd>{review.dueOn}</dd></div>
              <div><dt>Musicians sign by</dt><dd>{review.returnBy}</dd></div>
              {review.performance.requests && <div className="contract-review-wide"><dt>Requests</dt><dd>{review.performance.requests}</dd></div>}
            </dl>
          </section>
          <section className="contract-review-block" aria-label="Organiser and musicians">
            <h4>Organiser and musicians</h4>
            <p>{review.organizer.legalName} · CVR {review.organizer.cvr} · {review.organizer.address}</p>
            <ul className="contract-review-lineup">
              {review.members.map((member) => (
                <li key={member.id}>
                  <strong>{member.name}</strong>
                  <span>{member.email} · {member.method}</span>
                </li>
              ))}
            </ul>
          </section>
          {review.terms?.map((contract) => (
            <details className="quiet-disclosure" key={contract.performer.email}>
              <summary>
                {contract.performer.name} · Signed{" "}
                {contract.performerSignedAt.slice(0, 10)}
              </summary>
              <ContractTerms offer={contract.offer} />
              <p>
                {contract.performer.address} · {contract.performer.email}
              </p>
              <p>Signed by {contract.performerSigner}</p>
            </details>
          ))}
          {review.template.url ? (
            <a href={review.template.url} target="_blank" rel="noreferrer">
              Read the DMF standard contract
            </a>
          ) : (
            <details className="quiet-disclosure">
              <summary>Read the contract conditions</summary>
              <ContractConditions />
            </details>
          )}
          <label>
            Venue signer’s full name
            <input
              name="signer"
              autoComplete="name"
              required
              minLength={2}
              maxLength={300}
            />
          </label>
          {review.companyFirst && <p>After you sign, tick who gets a contract and send. Only musicians who played are paid.</p>}
          <label className="check">
            <input type="checkbox" name="accepted" required />I confirm these
            terms and sign on behalf of the venue.
          </label>
          <button type="submit" disabled={busy}>
            {busy
              ? "Saving signature…"
              : review.countersign
                ? "Countersign and send signed copies"
                : review.companyFirst ? "Sign for the venue" : "Confirm, sign and email musicians"}
          </button>
        </form>
      )}
    </section>
  );
}
