"use client";
import { venueConditionsVersion, venueTemplate } from "@/lib/contract-conditions";
import { useEffect, useState, type FormEvent } from "react";
import { signatureNameError, signsAs, today, money, longDate } from "@/lib/basics";
import type { ArtistPerformance, ContractOffer, Musician, SignedContract } from "@/lib/model";
import { BankFields } from "./BankFields";
import TaxFields from "./TaxFields";
import type { SensitiveDetails } from "./RevealSensitive";
import {
  ArtistPerformanceFields,
  ContractPdfLink,
  ContractReceipt,
  ContractTerms,
} from "./Contract";
import { bandSeed } from "@/lib/band-gradient";
import { GuestStage } from "./GuestStage";
import { GuestSteps, reviewPayment, reviewPerson, reviewShow } from "./GuestSteps";
import { useFieldMessage } from "./FieldMessage";
import { ViewportTheme } from "./ViewportTheme";
import { PrivacyNotice } from "./PrivacyNotice";

/** The same checks the server makes. They are large, so they arrive while the form is being filled in. */
const checks = () => import("@/lib/model");
type Details = {
  venue: {
    name: string;
    legalName: string;
    email: string;
  };
  profile: Partial<Musician> | null;
  masked?: SensitiveDetails;
  offer: Omit<ContractOffer, "performerEmail"> | null;
  signingOnly?: boolean;
  picture?: string;
  performerName?: string;
  performance?: Partial<ArtistPerformance>;
};

function demoDetails(signingOnly: boolean): Details {
  const venue = {
    name: "The Listening Room",
    legalName: "Example Venue ApS",
    email: "venue@example.com",
  };
  return {
    venue,
    profile: null,
    signingOnly,
    picture: bandSeed("demo"),
    performerName: signingOnly ? "Example Musician" : undefined,
    offer: signingOnly
      ? {
          organizer: {
            ...venue,
            address: "Example Street 12, Copenhagen",
            cvr: "12345678",
            phone: "",
          },
          performanceDate: today(),
          start: "20:00",
          end: "22:00",
          sets: 2,
          minutesPerSet: 45,
          fee: 315000,
          payOn: "",
          returnBy: today(),
          specialTerms: "",
          organizerSigner: "Example Organizer",
          organizerSignedAt: new Date().toISOString(),
          template: venueTemplate,
          conditionsVersion: venueConditionsVersion,
        }
      : null,
  };
}

export default function Registration({ token }: { token: string }) {
  const demo = token === "demo" || token === "demo-contract";
  const [details, setDetails] = useState<Details | null>(() =>
    demo ? demoDetails(token === "demo-contract") : null,
  );
  const [contract, setContract] = useState<SignedContract | null>(null);
  const [picture, setPicture] = useState<string>();
  const [error, setError] = useState("");
  const { onInvalid, message: fieldMessage } = useFieldMessage();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void checks().catch(() => {}); }, []);
  useEffect(() => {
    if (saved) window.scrollTo(0, 0);
  }, [saved]);
  useEffect(() => {
    if (demo) return;
    let active = true;
    const receipt = new URLSearchParams(location.search).has("receipt");
    fetch(
      "/api/register/" +
        encodeURIComponent(token) +
        (receipt ? "?receipt=1" : ""),
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error);
        if (active) {
          if (data.receipt) {
            setPicture(data.picture);
            setContract(data.receipt);
            setSaved(true);
            return;
          }
          setDetails(data);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [token, demo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const values = { cvr: "", cpr: "", ...fields };
    const signature = details?.offer
      ? {
          name: fields.signatureName,
          accepted: fields.signatureAccepted,
          version: details.offer.template.version,
        }
      : undefined;
    const contractName = details?.signingOnly ? details.performerName : String(fields.name ?? "");
    if (signature && contractName && !signsAs(String(signature.name), contractName)) {
      setError(signatureNameError(contractName));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { artistPerformanceSchema, musicianSchema, performerSignatureSchema } = await checks();
      const performance =
        !details?.offer || details.offer.artistPerformance
          ? artistPerformanceSchema.parse(fields)
          : undefined;
      if (demo) {
        if (details?.offer) {
          const signed = performerSignatureSchema.parse(signature);
          const email = String(fields.email ?? "");
          setContract({
            id: "Demo",
            paymentId: "Demo",
            musicianId: "Demo",
            offer: { ...details.offer, ...performance, performerEmail: email },
            performer: {
              name: "Example Musician",
              email,
              address: "Example address",
              phone: "",
              band: "",
              cvr: "",
              payee: "Individual",
            },
            performerSigner: signed.name,
            performerSignedAt: new Date().toISOString(),
          });
        } else musicianSchema.parse(values);
        setSaved(true);
        return;
      }
      const response = await fetch(
        "/api/register/" + encodeURIComponent(token),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...values, signature, performance }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      setContract(result.contract ?? null);
      setSaved(true);
    } catch (e) {
      setError(
        e instanceof Error && "issues" in e && Array.isArray(e.issues)
          ? e.issues[0]?.message || "Check the form and try again."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  const offer = details?.offer;
  const pdf = `/api/register/${encodeURIComponent(token)}/pdf`;
  const title = !details && !saved && error ? "We can’t open this page" : saved
    ? contract ? contract.offer.organizerSignedAt ? "Signed" : "Signature recorded" : "Thank you"
    : details?.signingOnly
      ? details.performerName ? `Sign your contract, ${details.performerName.trim().split(/\s+/)[0]}` : "Sign your contract"
      : "Your details";
  const signature = offer && (
    <fieldset className="form-fieldset">
      <legend>Your signature</legend>
      {details.signingOnly && (
        <label>
          Email this contract was sent to
          <input name="email" type="email" autoComplete="email" required />
        </label>
      )}
      <label>
        Type your full name
        <input name="signatureName" autoComplete="name" required minLength={2} maxLength={300} />
        {details.signingOnly && details.performerName && <span className="field-hint">As on the contract: {details.performerName}</span>}
      </label>
      <label className="check">
        <input name="signatureAccepted" type="checkbox" required />
        <span>{demo
          ? "Simulate accepting the contract."
          : offer.conditionsVersion === venueConditionsVersion
            ? "I have read the contract and its conditions, and I agree to them."
            : "I have read the DMF standard contract and agree to the performance terms above."}</span>
      </label>
    </fieldset>
  );
  const performanceFields = (!offer || offer.artistPerformance) && (
    <ArtistPerformanceFields value={details?.performance || details?.profile?.performance} />
  );
  const problem = error && <p className="error" role="alert">{error}</p>;
  const demoNote = demo && <p className="guest-hint">Demo. Use made-up details; nothing is saved.</p>;
  return (
    <main className={"guest-page" + (details && !saved && details.signingOnly ? "" : " guest-single")}>
      <ViewportTheme />
      <GuestStage picture={picture ?? details?.picture} label={details?.venue.name ?? contract?.offer.organizer.name} title={title}
        actions={saved && contract && !demo && contract.offer.conditionsVersion === venueConditionsVersion
          ? <a className="button action-primary" href={pdf + (details ? "" : "?receipt=1")} target="_blank" rel="noreferrer">Open as PDF</a> : undefined}>
        {!details && !saved && !error && <p role="status">Opening…</p>}
        {saved && <p>{demo ? "Demo only. Nothing was saved." : contract ? "You get a copy by email." : "Your details are saved."}</p>}
        {details && !saved && <p>
          {details.signingOnly && offer
            ? offer.organizerSignedAt
              ? `${details.venue.name} has signed. Check the terms, then sign with your name.`
              : "Check the terms, then sign with your name. The venue signs after the show."
            : [offer?.bookingAct || details.venue.name, offer?.performanceDate && longDate(offer.performanceDate)].filter(Boolean).join(", ")}
        </p>}
      </GuestStage>
      {error && (!details || saved) && <p className="error" role="alert">{error}</p>}
      {saved && contract && (
        <section className="desk-card guest-receipt">
          <ContractReceipt contract={contract} pdfHref={demo ? undefined : pdf + (details ? "" : "?receipt=1")} />
        </section>
      )}

      {details && !saved && details.signingOnly && offer && (
        <div className="guest-split">
          <div className="guest-work">
            <dl className="sign-facts">
              <div className="desk-card"><dt>Date</dt><dd>{longDate(offer.performanceDate)}</dd></div>
              <div className="sign-total"><dt>Your fee</dt><dd>{money(offer.fee)}</dd></div>
              {offer.start && <div className="desk-card"><dt>On stage</dt><dd>{offer.start}{offer.end && ` to ${offer.end}`}</dd></div>}
              {offer.payOn && <div className="desk-card"><dt>Payment date</dt><dd>{longDate(offer.payOn)}</dd></div>}
            </dl>
            <section className="desk-card guest-note" aria-label="Parties">
              <dl className="guest-facts">
                {offer.bookingAct && <div><dt>Band</dt><dd>{offer.bookingAct}</dd></div>}
                <div><dt>Organiser</dt><dd>{offer.organizer.legalName}<small>CVR {offer.organizer.cvr}</small></dd></div>
              </dl>
            </section>
            <details className="sign-more desk-card">
              <summary>The full contract<span>Read all</span></summary>
              <div>
                {!demo && offer.conditionsVersion === venueConditionsVersion && <ContractPdfLink href={pdf} />}
                <ContractTerms offer={offer} recordedPayment />
              </div>
            </details>
          </div>
          <form className="guest-form desk-card guest-sign" onSubmit={submit} onInvalidCapture={onInvalid}>
            {fieldMessage}
            <h2>Sign</h2>
            {demoNote}
            {performanceFields}
            {signature}
            {problem}
            <button className="calm-primary" disabled={busy}>{busy ? "Signing…" : demo ? "Simulate signing" : "Sign contract"}</button>
            <p className="guest-hint">You get a copy by email. Wrong details? Don&apos;t sign. Contact {details.venue.name} instead.</p>
          </form>
        </div>
      )}

      {details && !saved && !(details.signingOnly && offer) && (
        <GuestSteps note={demoNote} busy={busy} onSubmit={submit}
          submit={busy ? "Sending…" : offer ? demo ? "Simulate signing" : "Sign this contract" : "Send my details"}
          steps={[
            ...(details.signingOnly ? [] : [{
              name: "You", title: "About you", review: reviewPerson,
              children: <div className="desk-fields">
                <label>Legal name<input name="name" autoComplete="name" required defaultValue={details.profile?.name} /></label>
                <label>Email<input name="email" type="email" autoComplete="email" required defaultValue={details.profile?.email} /></label>
                <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel" defaultValue={details.profile?.phone} /></label>
                <label>Band (optional)<input name="band" defaultValue={details.profile?.band} /></label>
                <label className="desk-wide">Full address<input name="address" autoComplete="street-address" required minLength={5} defaultValue={details.profile?.address} /></label>
              </div>,
            }, {
              name: "Payment", title: "How you are paid", hint: "Used to pay you and to report your fee. The band can’t see it.", review: reviewPayment(details.masked),
              children: <>
                <div className="desk-fields"><TaxFields profile={details.profile} maskedCpr={details.masked?.cpr} /></div>
                <BankFields masked={details.masked} />
              </>,
            }]),
            ...(performanceFields ? [{ name: "The show", title: "The show", review: reviewShow, children: performanceFields }] : []),
            {
              name: "Check", title: "Check and send",
              children: <>
                {!details.signingOnly && <PrivacyNotice venue={details.venue} kind="musician" />}
                {offer && <section className="guest-terms" aria-labelledby="contract-heading">
                  <h2 id="contract-heading">Performance contract</h2>
                  <ContractTerms offer={offer} />
                </section>}
                {signature}
                {problem}
              </>,
            },
          ]} />
      )}
    </main>
  );
}
