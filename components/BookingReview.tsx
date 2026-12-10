"use client";
import { useWorkspaceHref } from "./WorkspaceSurface";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  money,
  type ArtistPerformance,
  type ContractOffer,
  type SignedContract,
} from "@/lib/model";
import { ContractTerms } from "./Contract";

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
  const href = useWorkspaceHref();
  const [review, setReview] = useState<Review>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setError("");
      setReview(undefined);
      try {
        const response = await fetch(
          "/api/sheet-approval?id=" + encodeURIComponent(id),
          { signal },
        );
        const result = await response.json();
        if (!response.ok) throw Error(result.error);
        if (result.signed)
          setMessage(
            "The company signature is already recorded. Open the booking to check artist signatures.",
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
      const response = await fetch("/api/sheet-approval", {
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
      onSigned?.();
      setReview(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="booking-form contract-review" aria-labelledby="approval-heading">
      <a href={href("/?booking=" + encodeURIComponent(id))}>Back to booking</a>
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
              {review.performance.getIn && <div><dt>Get-in</dt><dd>{review.performance.getIn}</dd></div>}
              <div><dt>Soundcheck</dt><dd>{review.performance.soundcheck}{review.performance.soundcheckTime && " · " + review.performance.soundcheckTime}</dd></div>
              {review.performance.genre && <div><dt>Genre</dt><dd>{review.performance.genre}</dd></div>}
              <div><dt>Fee per artist</dt><dd>{money(review.fee)}</dd></div>
              <div><dt>Total</dt><dd>{money(review.fee * review.members.length)}</dd></div>
              <div><dt>Payment due</dt><dd>{review.dueOn}</dd></div>
              <div><dt>Artist signatures due</dt><dd>{review.returnBy}</dd></div>
              {review.performance.requests && <div className="contract-review-wide"><dt>Requests</dt><dd>{review.performance.requests}</dd></div>}
            </dl>
          </section>
          <section className="contract-review-block" aria-label="Organizer and artists">
            <h4>Organizer and artists</h4>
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
          <a href={review.template.url} target="_blank" rel="noreferrer">
            Read the DMF standard contract
          </a>
          <label>
            Company signer’s full name
            <input
              name="signer"
              autoComplete="name"
              required
              minLength={2}
              maxLength={300}
            />
          </label>
          {review.companyFirst && <p>Signing requests go only to musicians recorded as having played, after the performance is confirmed.</p>}
          <label className="check">
            <input type="checkbox" name="accepted" required />I confirm these
            terms and sign on behalf of the venue.
          </label>
          <button type="submit" disabled={busy}>
            {busy
              ? "Saving signature…"
              : review.countersign
                ? "Countersign and send signed copies"
                : review.companyFirst ? "Sign for the company" : "Confirm, sign and email artists"}
          </button>
        </form>
      )}
    </section>
  );
}
