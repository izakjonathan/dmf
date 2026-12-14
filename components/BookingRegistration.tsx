"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Booking } from "@/lib/bookings";
import type { Musician } from "@/lib/model";
import { money } from "@/lib/model";
import { ArtistPerformanceFields } from "./Contract";
import { BankFields } from "./BankFields";
import type { SensitiveDetails } from "./RevealSensitive";
import { Brand } from "./WorkspaceChrome";
import { ViewportTheme } from "./ViewportTheme";
import { PrivacyNotice } from "./PrivacyNotice";
import { artistNextStep } from "@/lib/workflow-copy";
type Details = {
  booking: Pick<
    Booking,
    | "date"
    | "act"
    | "expectedMembers"
    | "performance"
    | "slot"
    | "venueNotes"
    | "fee"
    | "paymentType"
    | "dueOn"
  > & {
    registered: number;
    approved: boolean;
    registrationExpired?: boolean;
    artistFirst?: boolean;
    companyFirst?: boolean;
    venueSigned?: boolean;
    attendanceRecorded?: boolean;
    venueFee?: boolean;
  };
  venue: {
    name: string;
    email: string;
    legalName: string;
    collectCpr: boolean;
    address?: string;
    phone?: string;
  };
  members?: { name: string; signed: boolean }[];
  promotion?: Booking["promotion"];
  ticketPrice?: number;
  email?: string;
  isContact?: boolean;
  sharedPath?: string;
  profile?: Partial<Musician> | null;
  masked?: SensitiveDetails;
  registered?: boolean;
  paymentType?: string;
};

const formatShowDate = new Intl.DateTimeFormat("en-DK", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Copenhagen",
});
function showDateLabel(value: string) {
  const parsed = new Date(value + "T12:00:00Z");
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(parsed.valueOf()) &&
    parsed.toISOString().slice(0, 10) === value
    ? formatShowDate.format(parsed)
    : "Date not set";
}

function ShowPlan({ booking, venue, isContact, ticketPrice }: Pick<Details, "booking" | "venue" | "isContact" | "ticketPrice">) {
  const performance = booking.performance;
  const times = performance ?? booking.slot;
  const showTicketPrice = isContact && ticketPrice !== undefined;
  return (
    <section
      className="panel guest-show-plan"
      aria-labelledby="guest-plan-title"
    >
      <header className="guest-section-head">
        <div>
          <h2 id="guest-plan-title">Night sheet</h2>
          <p className="guest-meta">
            {times ? "Times set by the venue" : "Times not set yet"} ·
            Copenhagen time
          </p>
        </div>
        {times && (
          <button
            type="button"
            className="secondary guest-plan-print"
            onClick={() => window.print()}
          >
            Print plan
          </button>
        )}
      </header>
      <div className="guest-plan-print-heading">
        <p>{booking.act}</p>
        <p>
          {venue.name} ·{" "}
          <time dateTime={booking.date}>
            {showDateLabel(booking.date)}
          </time>
        </p>
      </div>
      {(booking.venueFee || showTicketPrice) && (
        <dl className="guest-agreed-terms">
          {booking.venueFee && <div><dt>Agreed fee per musician</dt><dd>{money(booking.fee)}</dd></div>}
          {showTicketPrice && <div><dt>Ticket price</dt><dd>{ticketPrice === 0 ? "Free entry" : money(ticketPrice)}</dd></div>}
        </dl>
      )}
      {times ? (
        <>
          <dl className="guest-show-times">
            <div>
              <dt>On stage</dt>
              <dd>{times.start}</dd>
            </div>
            <div>
              <dt>Off stage</dt>
              <dd>
                {times.end}
                {times.end < times.start && <small>Next day</small>}
              </dd>
            </div>
          </dl>
          {performance && (
            <p className="guest-plan-sets">
              {performance.sets} {performance.sets === 1 ? "set" : "sets"} ×{" "}
              {performance.minutesPerSet} min
            </p>
          )}
        </>
      ) : (
        <p className="guest-meta">
          Show times appear here once the venue has set them.
        </p>
      )}
      <dl className="guest-venue-facts">
        <div>
          <dt>Venue</dt>
          <dd>
            {venue.name}
            {venue.address && <small>{venue.address}</small>}
          </dd>
        </div>
        {venue.phone && (
          <div>
            <dt>On the night</dt>
            <dd><a href={"tel:" + venue.phone.replace(/[^+\d]/g, "")}>{venue.phone}</a></dd>
          </div>
        )}
        {booking.venueNotes && (
          <div className="guest-venue-notes">
            <dt>Notes from the venue</dt>
            <dd>{booking.venueNotes}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function LineupProgress({
  count,
  expected,
}: {
  count: number;
  expected?: number;
}) {
  return (
    <div className="guest-progress">
      <strong>{expected ? `${count} / ${expected}` : count}</strong>
      <span>
        {expected
          ? "musicians registered"
          : count === 1
            ? "registration received"
            : "registrations received"}
      </span>
    </div>
  );
}

function WhatsLeft({ booking, isContact, registered, onAddDetails }: Pick<Details, "booking"> & {
  isContact?: boolean;
  registered?: boolean;
  onAddDetails?: () => void;
}) {
  const remaining = Math.max(0, booking.expectedMembers - booking.registered);
  const lineupDone = Boolean(booking.performance) && booking.expectedMembers > 0 && remaining === 0;
  type Step = { label: string; detail?: string; done: boolean; action?: ReactNode };
  const steps: Step[] = isContact
    ? [
        {
          label: booking.performance ? "Sets and lineup size saved" : "Add your sets and lineup size",
          detail: booking.performance ? undefined : "How many musicians are playing and how long your sets are.",
          done: Boolean(booking.performance),
          action: !booking.performance && onAddDetails
            ? <button type="button" className="secondary" onClick={onAddDetails}>Add show details</button>
            : undefined,
        },
        {
          label: booking.performance
            ? `${booking.registered} of ${booking.expectedMembers} musicians registered`
            : `${booking.registered} ${booking.registered === 1 ? "musician" : "musicians"} registered`,
          detail: lineupDone ? undefined : booking.performance
            ? `${remaining} still ${remaining === 1 ? "needs" : "need"} to add their details.`
            : "Musicians can register as soon as they have the link.",
          done: lineupDone,
        },
      ]
    : [{ label: registered ? "Your details are in" : "Add your details", done: Boolean(registered) }];
  steps.push(
    ...(booking.companyFirst ? [{ label: "The venue signs the contract", done: Boolean(booking.venueSigned) }] : []),
    { label: "The venue confirms who played", done: Boolean(booking.attendanceRecorded) },
    { label: isContact ? "Each musician signs and gets paid" : "You sign your contract and get paid", done: false },
  );
  const current = steps.findIndex(step => !step.done);
  return <section className="panel guest-left" aria-labelledby="guest-left-title">
    <h2 id="guest-left-title">{current === -1 ? "All done" : "What’s left"}</h2>
    <ol>{steps.map((step, index) => <li key={step.label} data-state={step.done ? "done" : index === current ? "current" : "todo"}>
      <span className="guest-left-mark" aria-hidden="true">{step.done && <svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 12l5 5 9-10" fill="none" stroke="currentColor" strokeWidth="2.4" /></svg>}</span>
      <div>
        <strong>{step.label}{step.done && <span className="sr-only"> (done)</span>}</strong>
        {step.detail && <p className="guest-meta">{step.detail}</p>}
        {step.action}
      </div>
    </li>)}</ol>
  </section>;
}

export default function BookingRegistration({ token }: { token: string }) {
  const [details, setDetails] = useState<Details>();
  const [expired, setExpired] = useState(false);
  const [verification, setVerification] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [payee, setPayee] = useState("Individual");
  const [paymentType, setPaymentType] = useState("");
  const editor = useRef<HTMLDetailsElement>(null);
  const promotionEditor = useRef<HTMLDetailsElement>(null);
  const verificationEditor = useRef<HTMLDetailsElement>(null);

  function openActEditor(section: "schedule" | "promotion") {
    if (!editor.current) return;
    editor.current.open = true;
    if (section === "promotion" && promotionEditor.current) {
      promotionEditor.current.open = true;
    }
    const target = editor.current.querySelector<HTMLElement>(
      section === "schedule" ? '[name="start"]' : '[name="bio"]',
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }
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
  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: "act" | "register" | "verify",
  ) {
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
          if (action === "act") {
            if (editor.current) editor.current.open = false;
            setFocusShare(!details?.booking.performance);
          }
          if (action === "register") {
            setVerification("");
            const url = new URL(location.href);
            url.searchParams.delete("verify");
            history.replaceState(history.state, "", url);
            setDetails((current) => ({
              ...current!, ...result, registered: true,
              profile: undefined, masked: undefined, email: undefined, paymentType: undefined,
              promotion: result.promotion, ticketPrice: result.ticketPrice,
            }));
          } else setDetails((current) => ({ ...current!, ...result }));
        }
      }
      setMessage(
        result.message ||
          (action === "register"
            ? "Your details are saved for this booking. Check your email for the signing link once the lineup is complete."
            : action === "act"
              ? result.booking?.registrationExpired
                ? "Schedule saved. Registration is now closed."
                : "Show details saved."
              : "Check your inbox for your private link."),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const { booking, venue } = details ?? {};
  const dateLabel = booking && showDateLabel(booking.date);
  const remaining = booking
    ? Math.max(0, booking.expectedMembers - booking.registered)
    : 0;
  const canEditAct = details?.isContact && !booking?.approved;
  const lineupFull = Boolean(booking?.performance && remaining === 0);
  const canStartRegistration = details && booking && !booking.approved &&
    !details.registered && (!details.isContact || !details.sharedPath);
  // A new musician can register straight from the shared link; changing existing details
  // still needs the private email link.
  const directRegistration = Boolean(booking && !booking.approved && !verification &&
    !details?.isContact && !details?.registered && !lineupFull);
  const showMusicianForm = Boolean(booking && !booking.approved &&
    ((verification && (!lineupFull || details?.registered)) || directRegistration));
  const showVerificationForm = canStartRegistration && !verification;
  const hasPromotion = Boolean(
    details?.promotion?.bio ||
      details?.promotion?.photoUrl ||
      details?.promotion?.website,
  );
  return (
    <main className="gate registration booking-registration">
      <ViewportTheme />
      <div className="registration-intro">
        <div className="gate-inner">
          <header>
            <Brand linked={false} />
          </header>
          {details && (
            <p className="guest-role">
              {details.isContact ? `${details.venue.name} · your booking` : `${details.venue.name} · join the lineup`}
            </p>
          )}
          <h1>
            {expired
              ? "Registration closed"
              : booking?.act || "Booking details"}
          </h1>
          {booking && venue && (
            <dl className="guest-poster-facts">
              <div><dt>Date</dt><dd><time dateTime={booking.date}>{dateLabel}</time></dd></div>
              {(booking.performance ?? booking.slot) && <div><dt>On stage</dt><dd>
                {(booking.performance ?? booking.slot)!.start} to {(booking.performance ?? booking.slot)!.end}</dd></div>}
            </dl>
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
        {details && booking && venue && (
          <div className="guest-portal-layout">
            <div className="guest-portal-work">
            {canEditAct && details.sharedPath && (
              <section className="panel guest-invite" aria-labelledby="guest-invite-title">
                <h2 id="guest-invite-title">{lineupFull ? "Your lineup" : "Invite your musicians"}</h2>
                {lineupFull ? <p className="guest-meta">Everyone is registered. Change the lineup size under show details if someone else is joining.</p> : <>
                <p className="guest-meta">Send one link to the whole band. Each musician opens it and adds their own contact and payment details.</p>
                <button type="button" ref={shareButton} className="booking-job-button guest-share-button" onClick={() => void shareMusicianLink()}>
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6" fill="none" stroke="currentColor" strokeWidth="2.2" /></svg>
                  Share the musician link
                </button>
                </>}
                {showManualLink && (
                  <label className="booking-manual-link">
                    Link to copy
                    <input readOnly value={typeof location === "undefined"
                      ? details.sharedPath
                      : new URL(details.sharedPath, location.origin).href}
                      onFocus={(event) => event.currentTarget.select()} />
                  </label>
                )}
                {copyMessage && <p className="guest-meta workflow-copy-result" role="status">{copyMessage}</p>}
                <ul className="guest-lineup" aria-label="Lineup">
                  {(details.members ?? []).map((member, index) => (
                    <li key={index} data-done={member.signed || undefined}>
                      <span>{member.name}</span>
                      <small>{member.signed ? "Signed" : "Registered"}</small>
                    </li>
                  ))}
                  {booking.performance && remaining > 0 && <li data-pending>
                    <span>{remaining} more {remaining === 1 ? "musician" : "musicians"}</span><small>Not yet</small>
                  </li>}
                </ul>
                {!lineupFull && !verification && !details.registered && (
                  <a className="link" href={details.sharedPath}>I’m playing too: add my own details</a>
                )}
              </section>
            )}
            {details.isContact && !booking.approved && (
              <WhatsLeft booking={booking} isContact onAddDetails={canEditAct ? () => openActEditor("schedule") : undefined} />
            )}
            {canEditAct && booking.performance && !hasPromotion && (
              <p className="guest-promo-hint">
                <button type="button" className="link" onClick={() => openActEditor("promotion")}>Add a bio, photo or website</button>
                <span className="guest-meta"> for the venue’s promotion (optional)</span>
              </p>
            )}
            {!details.isContact && (
              <section className="panel guest-registration-status" aria-labelledby="guest-registration-title">
                <header className="guest-section-head">
                  <h2 id="guest-registration-title">
                    {booking.approved ? "Registration closed" : lineupFull ? "Lineup complete" : "Registration open"}
                  </h2>
                  <LineupProgress count={booking.registered} expected={booking.performance ? booking.expectedMembers : undefined} />
                </header>
                <p className="guest-meta">
                  {booking.approved
                    ? "The lineup is closed. The venue will email each musician their own signing link when it’s ready."
                    : details.registered
                      ? artistNextStep({ hasSchedule: Boolean(booking.performance), registrationClosed: false, registered: true }).detail
                      : lineupFull
                        ? "Already registered? Request a private email link to review your details. Contact your band contact if you still need a lineup slot."
                        : "Add your contact and payment details below to join this booking."}
                </p>
                {(showMusicianForm || showVerificationForm) && (
                  <div className="guest-registration-actions">
                    {showMusicianForm && (
                      <a className="secondary" href="#musician-details">
                        {details.registered ? "Review my details" : "Add my personal and payment details"}
                      </a>
                    )}
                    {showVerificationForm && (
                      <a className="button secondary" href="#musician-private-link" onClick={() => {
                        if (verificationEditor.current) verificationEditor.current.open = true;
                      }}>
                        Already registered? Get my private link
                      </a>
                    )}
                  </div>
                )}
              </section>
            )}
            {booking.approved ? (
              <div className="panel">
                <p>
                  {details.isContact
                    ? "Registration is closed. For any changes, contact "
                    : "Need help? Contact "}
                  <a href={"mailto:" + details.venue.email}>
                    {details.venue.email}
                  </a>
                  .
                </p>
              </div>
            ) : (
              <>
                {details.isContact && (
                  <details
                    className="panel contact-schedule guest-act-editor quiet-disclosure"
                    ref={editor}
                  >
                    <summary>
                      <span>
                        {booking.performance ? "Edit show details" : "Show details form"}
                        <span className="guest-meta">Schedule, lineup and promotion</span>
                      </span>
                    </summary>
                    <form
                      className="booking-job-form"
                      onSubmit={(e) => void submit(e, "act")}
                    >
                      <ArtistPerformanceFields
                        contact
                        slot={booking.slot}
                        value={booking.performance}
                      />
                      <fieldset className="form-fieldset">
                        <legend>Lineup</legend>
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
                          {!details.booking.venueFee && (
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
                      </fieldset>
                      <details
                        className="booking-optional-fields quiet-disclosure"
                        ref={promotionEditor}
                      >
                        <summary>
                          Promotion <span className="guest-meta">Optional</span>
                        </summary>
                        <p className="guest-meta">
                          Share the materials the venue can use to promote this
                          show.
                        </p>
                        <label>
                          Short act bio
                          <textarea
                            name="bio"
                            maxLength={4000}
                            defaultValue={details.promotion?.bio}
                          />
                        </label>
                        <div className="grid">
                          <label>
                            Press photo link
                            <input
                              name="photoUrl"
                              type="url"
                              maxLength={1000}
                              defaultValue={details.promotion?.photoUrl}
                            />
                          </label>
                          <label>
                            Website or social link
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
                          {busy ? "Saving…" : "Save show details"}
                        </button>
                      </div>
                    </form>
                  </details>
                )}
                {showMusicianForm && (
                  <form
                    className="panel booking-job-form"
                    onSubmit={(e) => void submit(e, "register")}
                  >
                    <h2 id="musician-details" tabIndex={-1}>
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
                      {!details.booking.venueFee && details.booking.fee > 0 && (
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
                {showVerificationForm && (
                    <details className="panel quiet-disclosure" ref={verificationEditor}>
                      <summary>
                        Request a private link
                      </summary>
                      <form
                        className="booking-form"
                        onSubmit={(e) => void submit(e, "verify")}
                      >
                        <p className="fine">
                          We’ll email you a private link to add or update your details for this booking.
                          {!details.isContact &&
                            " If you’re the booking contact, you can also use it to edit the schedule."}
                        </p>
                        <label>
                          Email
                          <input
                            id="musician-private-link"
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
              {!details.isContact && !booking.approved && (details.registered || !lineupFull) && <WhatsLeft booking={booking} registered={details.registered} />}
            </div>
            <aside className="guest-portal-reference" aria-label="Agreed booking details">
              <ShowPlan booking={booking} venue={venue} isContact={details.isContact} ticketPrice={details.ticketPrice} />
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
