"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Booking } from "@/lib/bookings";
import type { Musician } from "@/lib/model";
import { money } from "@/lib/model";
import { ArtistPerformanceFields } from "./Contract";
import { BankFields } from "./BankFields";
import type { SensitiveDetails } from "./RevealSensitive";
import { Brand } from "./WorkspaceChrome";
import { ViewportTheme } from "./ViewportTheme";
import { PrivacyNotice } from "./PrivacyNotice";
import { WorkflowHint } from "./WorkflowHint";
import { artistNextStep } from "@/lib/workflow-copy";
type Details = {
  booking: Pick<
    Booking,
    | "date"
    | "act"
    | "expectedMembers"
    | "performance"
    | "fee"
    | "paymentType"
    | "dueOn"
  > & {
    registered: number;
    approved: boolean;
    registrationExpired?: boolean;
    artistFirst?: boolean;
    venueFee?: boolean;
  };
  venue: {
    name: string;
    email: string;
    legalName: string;
    collectCpr: boolean;
  };
  promotion?: Booking["promotion"];
  email?: string;
  isContact?: boolean;
  sharedPath?: string;
  profile?: Partial<Musician> | null;
  masked?: SensitiveDetails;
  registered?: boolean;
  paymentType?: string;
};
export default function BookingRegistration({ token }: { token: string }) {
  const [details, setDetails] = useState<Details>();
  const [expired, setExpired] = useState(false);
  const [verification, setVerification] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [payee, setPayee] = useState("Individual");
  const [paymentType, setPaymentType] = useState("");
  const endpoint = "/api/bookings/" + encodeURIComponent(token);
  useEffect(() => {
    let active = true;
    const proof = new URLSearchParams(location.search).get("verify") || "";
    setVerification(proof);
    fetch(endpoint + (proof ? "?verify=" + encodeURIComponent(proof) : ""))
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 410 && active) {
          setExpired(true);
          setDetails(undefined);
        }
        if (!response.ok) throw Error(data.error);
        return data;
      })
      .then((data) => {
        if (active) {
          setDetails(data);
          setPayee(data.profile?.payee || "Individual");
          setPaymentType(
            data.paymentType || data.profile?.preferredPaymentType || "",
          );
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [endpoint]);
  const [copyMessage, setCopyMessage] = useState("");
  const [showManualLink, setShowManualLink] = useState(false);
  const [focusShare, setFocusShare] = useState(false);
  const shareButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusShare) return;
    if (shareButton.current) {
      shareButton.current.focus();
      shareButton.current.scrollIntoView({ block: "nearest" });
    }
    setFocusShare(false);
  }, [focusShare, details?.booking.performance]);
  async function shareMusicianLink() {
    if (!details?.sharedPath) return;
    const url = new URL(details.sharedPath, location.origin).href;
    setCopyMessage("");
    setShowManualLink(false);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "Musician registration", url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopyMessage("Musician registration link copied.");
    } catch {
      setShowManualLink(true);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const payload =
      action === "act"
        ? {
            performance: fields,
            expectedMembers: fields.expectedMembers,
            fee: details!.booking.venueFee
              ? details!.booking.fee
              : Math.round(Number(fields.fee) * 100),
            promotion: {
              bio: fields.bio,
              photoUrl: fields.photoUrl,
              website: fields.website,
            },
          }
        : action === "register"
          ? {
              profile: {
                cpr: "",
                cvr: "",
                band: details!.booking.act,
                ...fields,
                email: details!.email || fields.email,
              },
            }
          : { email: fields.email };
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          verification,
          privacyAcknowledged: fields.privacyAcknowledged,
          ...payload,
        }),
      });
      const result = await response.json();
      if (response.status === 410) {
        setExpired(true);
        setDetails(undefined);
      }
      if (!response.ok) throw Error(result.error || "Please try again.");
      if (result.booking) {
        if (result.booking.registrationExpired) {
          setExpired(true);
          setDetails(undefined);
        } else {
          if (action === "act") setFocusShare(true);
          setDetails((current) => ({
            ...current!,
            ...result,
            registered: action === "register" || current?.registered,
          }));
        }
      }
      setMessage(
        result.message ||
          (action === "register"
            ? "Your details are saved for this booking. Check your email for the signing link once the lineup is complete."
            : action === "act"
              ? result.booking?.registrationExpired
                ? "Schedule saved. Registration is now closed."
                : "Schedule saved. Share the musician registration link with each performer."
              : "Check your inbox for your private link."),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="gate registration booking-registration">
      <ViewportTheme />
      <div className="registration-intro">
        <div className="gate-inner">
          <header>
            <Brand />
          </header>
          <h1>
            {expired
              ? "Registration closed"
              : !details
              ? "Booking details"
              : details.isContact
                ? "Band contact"
                : "Musician registration"}
          </h1>
          {details && (
            <>
              <p className="lead">
                {details.booking.act} · {details.booking.date}
              </p>
              <p className="booking-registration-venue">{details.venue.name}</p>
            </>
          )}
        </div>
      </div>
      <div className="gate-inner registration-content">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="banner" role="status">
            {message}
          </p>
        )}
        {!details && !error && !expired && <p>Opening booking…</p>}
        {details && (
          <>
            <WorkflowHint
              {...artistNextStep({
                isContact: details.isContact,
                hasSchedule: Boolean(details.booking.performance),
                registrationClosed: details.booking.approved,
                registered: details.registered,
              })}
            />
            <p className="fine">
              {details.booking.performance
                ? `${details.booking.registered} of ${details.booking.expectedMembers} musicians registered.`
                : `${details.booking.registered} registered. The band contact will confirm the lineup size.`}{" "}
              Each musician needs to register before playing.
            </p>
            {details.booking.approved ? (
              <div className="panel">
                <p>
                  Need help? Contact{" "}
                  <a href={"mailto:" + details.venue.email}>
                    {details.venue.email}
                  </a>
                  .
                </p>
              </div>
            ) : (
              <>
                {details.isContact &&
                  details.booking.performance &&
                  details.sharedPath && (
                    <section
                      className="panel booking-share-panel"
                      aria-labelledby="share-musician-heading"
                    >
                      <h2 id="share-musician-heading">
                        Musician registration link
                      </h2>
                      <p className="fine">
                        Send this link to each performer. Keep your band contact
                        link private.
                      </p>
                      <button
                        type="button"
                        ref={shareButton}
                        className="booking-job-button"
                        onClick={() => void shareMusicianLink()}
                      >
                        Share musician registration link
                      </button>
                      {showManualLink && (
                        <label className="booking-manual-link">
                          Link to copy
                          <input
                            readOnly
                            value={
                              typeof location === "undefined"
                                ? details.sharedPath
                                : new URL(details.sharedPath, location.origin)
                                    .href
                            }
                            onFocus={(event) => event.currentTarget.select()}
                          />
                        </label>
                      )}
                      {copyMessage && (
                        <p className="fine workflow-copy-result" role="status">
                          {copyMessage}
                        </p>
                      )}
                      {!verification && !details.registered && (
                        <a className="link" href={details.sharedPath}>
                          I’m performing too: register myself
                        </a>
                      )}
                    </section>
                  )}
                {details.isContact && (
                  <details
                    className="panel contact-schedule quiet-disclosure"
                    open={!details.booking.performance || undefined}
                  >
                    <summary>
                      {details.booking.performance
                        ? "Review or edit the schedule and lineup"
                        : "Schedule and lineup"}
                    </summary>
                    <form
                      className="booking-job-form"
                      onSubmit={(e) => void submit(e, "act")}
                    >
                      <p className="fine">
                        Enter the details for the whole act once.
                      </p>
                      <div className="grid">
                        <label>
                          Number of musicians
                          <input
                            name="expectedMembers"
                            type="number"
                            required
                            min={1}
                            max={100}
                            defaultValue={Math.max(
                              details.booking.registered,
                              details.booking.expectedMembers,
                            )}
                          />
                        </label>
                        {details.booking.venueFee ? (
                          <p>
                            Agreed fee per musician ·{" "}
                            {money(details.booking.fee)}
                          </p>
                        ) : (
                          <label>
                            Agreed fee per musician (DKK)
                            <input
                              name="fee"
                              type="number"
                              min="0.01"
                              step="0.01"
                              required
                              defaultValue={
                                details.booking.fee
                                  ? details.booking.fee / 100
                                  : ""
                              }
                            />
                          </label>
                        )}
                      </div>
                      <ArtistPerformanceFields
                        contact
                        value={details.booking.performance}
                      />
                      <details
                        className="booking-optional-fields quiet-disclosure"
                        open={
                          Boolean(
                            details.promotion?.bio ||
                              details.promotion?.photoUrl ||
                              details.promotion?.website,
                          ) || undefined
                        }
                      >
                        <summary>Add promotion details (optional)</summary>
                        <label>
                          Act bio for promotion (optional)
                          <textarea
                            name="bio"
                            maxLength={4000}
                            defaultValue={details.promotion?.bio}
                          />
                        </label>
                        <div className="grid">
                          <label>
                            Press photo link (optional)
                            <input
                              name="photoUrl"
                              type="url"
                              maxLength={1000}
                              defaultValue={details.promotion?.photoUrl}
                            />
                          </label>
                          <label>
                            Website or social link (optional)
                            <input
                              name="website"
                              type="url"
                              maxLength={1000}
                              defaultValue={details.promotion?.website}
                            />
                          </label>
                        </div>
                      </details>
                      <PrivacyNotice venue={details.venue} kind="contact" />
                      <div className="row">
                        <button className="booking-job-button" disabled={busy}>
                          {busy ? "Saving…" : "Save schedule and lineup"}
                        </button>
                      </div>
                    </form>
                  </details>
                )}
                {(details.isContact && !verification && details.sharedPath) ||
                (details.registered && !verification) ? null : (
                  <form
                    className="panel booking-job-form"
                    onSubmit={(e) => void submit(e, "register")}
                  >
                    <h2>
                      {details.registered
                        ? "Confirm or update your details"
                        : "Your musician details"}
                    </h2>
                    <div className="grid">
                      <label>
                        Legal name
                        <input
                          name="name"
                          autoComplete="name"
                          defaultValue={details.profile?.name}
                          required
                          minLength={2}
                          maxLength={300}
                        />
                      </label>
                      <label>
                        Email
                        <input
                          name="email"
                          defaultValue={details.email}
                          type="email"
                          autoComplete="email"
                          readOnly={Boolean(details.email)}
                          required
                        />
                      </label>
                      <label>
                        Contact phone (optional)
                        <input
                          name="phone"
                          type="tel"
                          autoComplete="tel"
                          defaultValue={details.profile?.phone}
                          maxLength={300}
                        />
                      </label>
                      <label>
                        Full address
                        <input
                          name="address"
                          autoComplete="street-address"
                          defaultValue={details.profile?.address}
                          required
                          minLength={5}
                          maxLength={300}
                        />
                      </label>
                    </div>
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
                    {payee === "Business" && (
                      <label>
                        CVR
                        <input
                          name="cvr"
                          pattern="[0-9]{8}"
                          inputMode="numeric"
                          defaultValue={details.profile?.cvr}
                          required
                        />
                      </label>
                    )}
                    {details.venue.collectCpr && (
                      <label>
                        CPR (optional)
                        <input
                          placeholder={details.masked?.cpr}
                          name="cpr"
                          pattern="[0-9]{6}-?[0-9]{4}"
                          autoComplete="off"
                        />
                      </label>
                    )}
                    <label>
                      Preferred payment method
                      <select
                        name="preferredPaymentType"
                        value={paymentType}
                        onChange={(e) => setPaymentType(e.target.value)}
                        required
                      >
                        <option value="" disabled>
                          Select payment method
                        </option>
                        <option>Cash</option>
                        <option>Bank transfer</option>
                        <option>Mobilepay</option>
                      </select>
                    </label>
                    {paymentType === "Mobilepay" && (
                      <label>
                        MobilePay number
                        <input
                          name="mobilePayNumber"
                          type="tel"
                          autoComplete="off"
                          placeholder={details.masked?.mobilePayNumber}
                          required={!details.masked?.mobilePayNumber}
                        />
                      </label>
                    )}
                    {paymentType === "Bank transfer" && (
                      <BankFields masked={details.masked} />
                    )}
                    <p className="fine">
                      {paymentType && <>Payment method · {paymentType}. </>}{" "}
                      {details.booking.fee > 0 && (
                        <>Fee per musician · {money(details.booking.fee)}.</>
                      )}
                    </p>
                    <PrivacyNotice venue={details.venue} kind="musician" />
                    <button className="booking-job-button" disabled={busy}>
                      {busy
                        ? "Saving…"
                        : details.registered
                          ? "Save updated details"
                          : "Register me for this booking"}
                    </button>
                  </form>
                )}
                {!verification &&
                  !details.registered &&
                  (!details.isContact || !details.sharedPath) && (
                    <details className="panel quiet-disclosure">
                      <summary>
                        Reuse saved details or update your registration
                      </summary>
                      <form
                        className="booking-form"
                        onSubmit={(e) => void submit(e, "verify")}
                      >
                        <p className="fine">
                          We’ll email you a private link to use your existing
                          details or correct your entry.
                          {!details.isContact &&
                            " If you’re the booking contact, you can also use it to edit the schedule."}
                        </p>
                        <label>
                          Email
                          <input
                            name="email"
                            type="email"
                            required
                            autoComplete="email"
                          />
                        </label>
                        <button disabled={busy}>Email me a private link</button>
                      </form>
                    </details>
                  )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
