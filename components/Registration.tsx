"use client";
import { venueConditionsVersion, venueTemplate } from "@/lib/contract-conditions";
import { useEffect, useState, type FormEvent } from "react";
import {
  artistPerformanceSchema,
  musicianSchema,
  performerSignatureSchema,
  today,
  type ArtistPerformance,
  type ContractOffer,
  type Musician,
  type SignedContract,
  money,
} from "@/lib/model";
import { BankFields } from "./BankFields";
import TaxFields from "./TaxFields";
import type { SensitiveDetails } from "./RevealSensitive";
import {
  ArtistPerformanceFields,
  ContractPdfLink,
  ContractReceipt,
  ContractTerms,
} from "./Contract";
import { Brand } from "./WorkspaceChrome";
import { ViewportTheme } from "./ViewportTheme";
import { PrivacyNotice } from "./PrivacyNotice";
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
  performerName?: string;
  performance?: Partial<ArtistPerformance>;
};
const dayFormat = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const longDate = (date: string) => /^\d{4}-\d\d-\d\d$/.test(date) ? dayFormat.format(new Date(date + "T12:00:00Z")) : date;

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
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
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
    setBusy(true);
    setError("");
    try {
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
  return (
    <main className="gate registration musician-signing">
      <ViewportTheme />
      <div className="registration-intro">
        <div className="gate-inner">
          <header>
            <Brand />
            {demo && <span className="eyebrow">Demo</span>}
          </header>
          <h1>
            {saved && contract
              ? contract.offer.organizerSignedAt
                ? "Signed contract"
                : "Signature recorded"
              : details?.signingOnly
                ? details.performerName
                  ? `Sign your contract, ${details.performerName.trim().split(/\s+/)[0]}`
                  : "Sign your contract"
                : "Musician details"}
          </h1>
          {details && !saved && (
            <p className="lead">
              {details.signingOnly && details.offer
                ? details.offer.organizerSignedAt
                  ? `${details.venue.name} has signed and confirmed you played. Check the terms, then sign with your name.`
                  : "Check the terms, then sign with your name. The venue signs after the show."
                : <>{details.offer?.bookingAct || details.venue.name}
                  {details.offer?.performanceDate && " · " + details.offer.performanceDate}</>}
            </p>
          )}
        </div>
      </div>
      <div className="gate-inner registration-content">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {!details && !saved && !error && <p>Opening registration…</p>}
        {saved && (
          <div className="panel">
            {demo && (
              <p className="banner">
                Demo only. No agreement or details were saved.
              </p>
            )}
            {contract ? (
              <ContractReceipt
                contract={contract}
                pdfHref={demo ? undefined : `/api/register/${encodeURIComponent(token)}/pdf` + (details ? "" : "?receipt=1")}
              />
            ) : (
              <h2>Details received</h2>
            )}
          </div>
        )}

        {details && !saved && (
          <form className={"panel booking-job-form" + (details.signingOnly ? " signing-form" : "")} onSubmit={submit}>
            {demo && (
              <p className="banner">Use fictional details to try this form.</p>
            )}
            {details.signingOnly ? null : (
              <>
                <div className="grid">
                  <label>
                    Legal name
                    <input
                      name="name"
                      required
                      defaultValue={details.profile?.name}
                    />
                  </label>
                  <label>
                    Email
                    <input
                      name="email"
                      type="email"
                      required
                      defaultValue={details.profile?.email}
                    />
                  </label>
                  <label>
                    Phone (optional)
                    <input
                      name="phone"
                      type="tel"
                      defaultValue={details.profile?.phone}
                    />
                  </label>
                  <label>
                    Band (optional)
                    <input name="band" defaultValue={details.profile?.band} />
                  </label>
                </div>
                <label>
                  Full address
                  <input
                    name="address"
                    required
                    minLength={5}
                    defaultValue={details.profile?.address}
                  />
                </label>
                <TaxFields
                  profile={details.profile}
                  maskedCpr={details.masked?.cpr}
                />
                <BankFields masked={details.masked} />
                <PrivacyNotice venue={details.venue} kind="musician" />
              </>
            )}
            {(!details.offer || details.offer.artistPerformance) && (
              <ArtistPerformanceFields
                value={details.performance || details.profile?.performance}
              />
            )}
            {details.offer && details.signingOnly && (
              <section className="signing-card" aria-labelledby="terms-heading">
                <h2 id="terms-heading">The terms</h2>
                <dl className="signing-summary">
                  <div><dt>Performed</dt><dd>{longDate(details.offer.performanceDate)}</dd></div>
                  {details.offer.start && <div><dt>Time</dt><dd>{details.offer.start}{details.offer.end && ` to ${details.offer.end}`}</dd></div>}
                  {details.offer.bookingAct && <div><dt>Band</dt><dd>{details.offer.bookingAct}</dd></div>}
                  <div><dt>Your fee</dt><dd className="signing-fee">{money(details.offer.fee)}</dd></div>
                  <div className="signing-wide"><dt>Organiser</dt><dd>{details.offer.organizer.legalName}, CVR {details.offer.organizer.cvr}</dd></div>
                  {details.offer.payOn && <div className="signing-wide"><dt>Paid on</dt><dd>{longDate(details.offer.payOn)}</dd></div>}
                </dl>
                <details className="signing-full">
                  <summary>Read the full contract</summary>
                  {!demo && details.offer.conditionsVersion === venueConditionsVersion && (
                    <ContractPdfLink href={`/api/register/${encodeURIComponent(token)}/pdf`} />
                  )}
                  <ContractTerms offer={details.offer} recordedPayment />
                </details>
              </section>
            )}
            {details.offer && (
              <section
                className={details.signingOnly ? "signing-card" : "contract-signing"}
                aria-labelledby="contract-heading"
              >
                <h2 id="contract-heading">{details.signingOnly ? "Sign" : "Performance contract"}</h2>
                {!details.signingOnly && <ContractTerms offer={details.offer} recordedPayment={details.signingOnly} />}
                <fieldset className="form-fieldset booking-signature-fields">
                  <legend className={details.signingOnly ? "sr-only" : undefined}>Your signature</legend>
                  {details.signingOnly && (
                    <label>
                      Email this contract was sent to
                      <input
                        name="email"
                        type="email"
                        autoComplete="email"
                        required
                      />
                    </label>
                  )}
                  <label>
                    Type your full name
                    <input
                      name="signatureName"
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={300}
                    />
                  </label>
                  <label className="check">
                    <input name="signatureAccepted" type="checkbox" required />{" "}
                    {demo
                      ? "Simulate accepting the contract."
                      : details.offer.conditionsVersion === venueConditionsVersion
                        ? "I have read the contract and its conditions, and I agree to them."
                        : "I have read the DMF standard contract and agree to the performance terms above."}
                  </label>
                </fieldset>
              </section>
            )}
            {details.signingOnly && <p className="fine signing-note">You get a copy by email. Wrong details? Don&apos;t sign. Contact {details.venue.name} instead.</p>}
            <button className={"booking-job-button" + (details.signingOnly ? " signing-submit" : "")} disabled={busy}>
              {busy
                ? "Submitting…"
                : details.offer
                  ? demo
                    ? "Simulate signing"
                    : details.signingOnly ? "Sign contract" : "Sign this contract"
                  : "Submit my details"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
