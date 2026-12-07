"use client";
import { useEffect, useState, type FormEvent } from "react";
import {
  artistPerformanceSchema,
  dmfTemplate,
  musicianSchema,
  performerSignatureSchema,
  today,
  type ArtistPerformance,
  type ContractOffer,
  type Musician,
  type SignedContract,
} from "@/lib/model";
import { BankFields } from "./BankFields";
import type { SensitiveDetails } from "./RevealSensitive";
import {
  ArtistPerformanceFields,
  ContractReceipt,
  ContractTerms,
} from "./Contract";
import { Brand } from "./WorkspaceChrome";
import { ColorModeButton } from "./ColorModeButton";
import { ViewportTheme } from "./ViewportTheme";
import { WorkflowHint } from "./WorkflowHint";
import { PrivacyNotice } from "./PrivacyNotice";
type Details = {
  venue: {
    name: string;
    legalName: string;
    email: string;
    collectCpr: boolean;
  };
  profile: Partial<Musician> | null;
  masked?: SensitiveDetails;
  offer: Omit<ContractOffer, "performerEmail"> | null;
  signingOnly?: boolean;
  performerName?: string;
  performance?: Partial<ArtistPerformance>;
};
function demoDetails(signingOnly: boolean): Details {
  const venue = {
    name: "The Listening Room",
    legalName: "Example Venue ApS",
    email: "venue@example.com",
    collectCpr: false,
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
          getIn: "",
          soundcheck: "",
          sets: 2,
          minutesPerSet: 45,
          fee: 315000,
          payOn: "",
          returnBy: today(),
          specialTerms: "",
          organizerSigner: "Example Organizer",
          organizerSignedAt: new Date().toISOString(),
          template: dmfTemplate,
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
  const [payee, setPayee] = useState("Individual");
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
          setPayee(data.profile?.payee || "Individual");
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
            <ColorModeButton />
            {demo && <span className="eyebrow">Demo</span>}
          </header>
          <h1>
            {saved && contract
              ? contract.offer.organizerSignedAt
                ? "Signed contract"
                : "Signature recorded"
              : details?.signingOnly
                ? "Review and sign"
                : "Musician details"}
          </h1>
          {details && (
            <p className="lead">
              {details.offer?.bookingAct || details.venue.name}
              {details.offer?.performanceDate &&
                " · " + details.offer.performanceDate}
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
              <ContractReceipt contract={contract} />
            ) : (
              <h2>Details received</h2>
            )}
          </div>
        )}
        {details?.signingOnly && !saved && !demo && (
          <WorkflowHint
            title="Check your agreement, then sign"
            detail="Use the email address that received this link. If the venue still needs to sign, your final copy will follow separately."
          />
        )}
        {details && !saved && (
          <form className="panel booking-job-form" onSubmit={submit}>
            {demo && (
              <p className="banner">Use fictional details to try this form.</p>
            )}
            {details.signingOnly ? (
              details.performerName && (
                <p className="fine">Contract for {details.performerName}.</p>
              )
            ) : (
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
                <label>
                  Payment recipient
                  <select
                    name="payee"
                    value={payee}
                    onChange={(e) => setPayee(e.target.value)}
                  >
                    <option>Individual</option>
                    <option>Business</option>
                  </select>
                </label>
                {payee === "Business" ? (
                  <label>
                    CVR
                    <input
                      name="cvr"
                      inputMode="numeric"
                      pattern="[0-9]{8}"
                      required
                      defaultValue={details.profile?.cvr}
                    />
                  </label>
                ) : (
                  details.venue.collectCpr && (
                    <label>
                      CPR (optional)
                      <input
                        name="cpr"
                        placeholder={details.masked?.cpr}
                        inputMode="numeric"
                        pattern="[0-9]{6}-?[0-9]{4}"
                        autoComplete="off"
                      />
                    </label>
                  )
                )}
                <BankFields masked={details.masked} />
                <PrivacyNotice venue={details.venue} kind="musician" />
              </>
            )}
            {(!details.offer || details.offer.artistPerformance) && (
              <ArtistPerformanceFields
                value={details.performance || details.profile?.performance}
              />
            )}
            {details.offer && (
              <section
                className="contract-signing"
                aria-labelledby="contract-heading"
              >
                <h2 id="contract-heading">DMF standard contract</h2>
                <ContractTerms
                  offer={details.offer}
                  recordedPayment={details.signingOnly}
                />
                <fieldset className="form-fieldset booking-signature-fields">
                  <legend>Your signature</legend>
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
                      ? "Simulate accepting the DMF contract."
                      : "I have read the DMF standard contract and agree to the performance terms above."}
                  </label>
                </fieldset>
              </section>
            )}
            <button className="booking-job-button" disabled={busy}>
              {busy
                ? "Submitting…"
                : details.offer
                  ? demo
                    ? "Simulate signing"
                    : "Sign this contract"
                  : "Submit my details"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
