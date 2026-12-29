"use client";
import TaxFields from "./TaxFields";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Booking } from "@/lib/bookings";
import type { Musician } from "@/lib/model";
import { money } from "@/lib/model";
import { ArtistPerformanceFields } from "./Contract";
import { BankFields } from "./BankFields";
import type { SensitiveDetails } from "./RevealSensitive";
import { BandPictureEditor, type PictureChange } from "./BandPictureEditor";
import { SignUpCode } from "./SignUpCode";
import { GuestStage } from "./GuestStage";
import { GuestSteps, reviewPayment, reviewPerson } from "./GuestSteps";
import { StatusMark } from "./CalmBookings";
import { useFieldMessage } from "./FieldMessage";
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
    picture: string;
    approved: boolean;
    registrationExpired?: boolean;
    artistFirst?: boolean;
    companyFirst?: boolean;
    venueSigned?: boolean;
    attendanceRecorded?: boolean;
    venueFee?: boolean;
    progress: { required: number; signed: number; paid: number; paymentReview: boolean };
  };
  venue: {
    name: string;
    email: string;
    legalName: string;
    address?: string;
    phone?: string;
  };
  members?: { name: string; signed: boolean }[];
  canAddPicture?: boolean;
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
      className="desk-card guest-plan"
      aria-labelledby="guest-plan-title"
    >
      <header>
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
            className="desk-soft guest-plan-print"
            onClick={() => window.print()}
          >
            Print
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
        <dl className="guest-facts guest-agreed">
          {booking.venueFee && <div><dt>Agreed fee per musician</dt><dd>{money(booking.fee)}</dd></div>}
          {showTicketPrice && <div><dt>Ticket price</dt><dd>{ticketPrice === 0 ? "Free entry" : money(ticketPrice)}</dd></div>}
        </dl>
      )}
      {times ? (
        <>
          <dl className="guest-facts guest-times">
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
      <dl className="guest-facts guest-where">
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

/** Who has to do a step, as the reader of the page would say it. */
type Turn = "You" | "Venue" | "Band contact" | "Musicians";

function WhatsLeft({ booking, isContact, registered }: Pick<Details, "booking" | "isContact" | "registered">) {
  const remaining = Math.max(0, booking.expectedMembers - booking.registered);
  const lineupDone = Boolean(booking.performance) && booking.expectedMembers > 0 && remaining === 0;
  const { required, signed, paid, paymentReview } = booking.progress;
  const noPerformers = Boolean(booking.attendanceRecorded) && required === 0;
  const paymentDetail = [
    booking.performance && required > 0 && `${paid} of ${required} paid`,
    paymentReview && "The venue is checking who played",
  ].filter(Boolean).join(" · ");
  type Step = { label: string; detail?: string; done: boolean; who: Turn };
  const venueSignature: Step = noPerformers && !booking.venueSigned
    ? { label: "No venue signature needed", done: true, who: "Venue" }
    : { label: "Venue signs", done: Boolean(booking.venueSigned), who: "Venue" };
  const attendance: Step = { label: "The show", done: Boolean(booking.attendanceRecorded), who: "Venue" };
  const musicianSignatures: Step = {
    label: noPerformers ? "No musician signatures needed" : "Musicians sign",
    who: isContact || !registered ? "Musicians" : "You",
    detail: !noPerformers && booking.performance && required > 0 ? `${signed} of ${required} signed` : undefined,
    done: noPerformers || (required > 0 && signed === required),
  };
  const signatureSteps = booking.companyFirst
    ? [venueSignature, musicianSignatures, attendance]
    : booking.artistFirst
      ? [musicianSignatures, attendance, venueSignature]
      : [venueSignature, musicianSignatures, attendance];
  const steps: Step[] = [
    {
      label: booking.performance ? "Sets and lineup size saved"
        : isContact ? "Add your sets and lineup size" : "Your band contact adds the sets and lineup size",
      detail: booking.performance || !isContact ? undefined : "How many musicians are playing and how long your sets are.",
      done: Boolean(booking.performance),
      who: isContact ? "You" : "Band contact",
    },
    {
      label: booking.performance
        ? `${booking.registered} of ${booking.expectedMembers} ${booking.expectedMembers === 1 ? "musician" : "musicians"} registered`
        : `${booking.registered} ${booking.registered === 1 ? "musician" : "musicians"} registered`,
      detail: lineupDone || booking.approved || booking.registrationExpired ? undefined : booking.performance
        ? `${remaining} still ${remaining === 1 ? "needs" : "need"} to add their details.`
        : "Musicians can register as soon as they have the link.",
      done: lineupDone,
      who: isContact || registered ? "Musicians" : "You",
    },
    ...signatureSteps,
    {
      label: noPerformers && !paymentReview ? "No payments due" : "Payment",
      who: "Venue",
      detail: paymentDetail,
      done: Boolean(booking.attendanceRecorded) && !paymentReview && paid === required,
    },
  ];
  const current = steps.findIndex(step => !step.done);
  // The contact still has a link to pass on while musicians are missing, so only then is there something to do.
  const turn = steps[current]?.who;
  const canRegister = !isContact && !registered && !lineupDone && !booking.approved && !booking.registrationExpired;
  const resting = turn && turn !== "You" && !canRegister && !(isContact && turn === "Musicians" && !lineupDone);
  return <section className="desk-card guest-left" aria-labelledby="guest-left-title">
    <h2 id="guest-left-title">{current === -1 ? "All done" : "What’s left"}</h2>
    {resting && <p className="guest-meta">Nothing for you to do right now.</p>}
    <ol>{steps.map((step, index) => <li key={step.label} aria-current={index === current ? "step" : undefined} data-state={step.done ? "done" : index === current ? "current" : "todo"}
      data-yours={step.who === "You" || undefined}>
      <span className="guest-left-mark" aria-hidden="true">{step.done ? <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg> : index + 1}</span>
      <div>
        <strong>{step.label}{step.done && <span className="sr-only"> (done)</span>}</strong>
        {step.detail && <p className="guest-meta">{step.detail}</p>}
      </div>
      {!step.done && <span className="guest-left-who">{step.who}</span>}
    </li>)}</ol>
  </section>;
}

export default function BookingRegistration({ token }: { token: string }) {
  const [details, setDetails] = useState<Details>();
  const [expired, setExpired] = useState(false);
  const [verification, setVerification] = useState("");
  const [error, setError] = useState("");
  const { onInvalid, message: fieldMessage } = useFieldMessage();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const notice = useRef<HTMLDivElement>(null);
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
      section === "schedule" ? 'input:not([type="hidden"])' : '[name="bio"]',
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }
  const endpoint = "/api/bookings/" + encodeURIComponent(token);
  // The answer to a form shows under the header, which can be far above the button on a phone.
  useEffect(() => {
    if (error || message) notice.current?.scrollIntoView({ block: "center" });
  }, [error, message]);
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
  async function savePicture(change: PictureChange) {
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "picture", verification: verification || undefined, data: change }) });
    const result = await response.json().catch(() => ({})) as Partial<Details> & { error?: string };
    if (!response.ok) throw Error(result.error || "The picture could not be saved. Try again.");
    setDetails((current) => ({ ...current!, ...result }));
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
        if (action === "act") {
          if (editor.current) editor.current.open = false;
          setFocusShare(!details?.booking.performance && !result.booking.registrationExpired);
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
      setMessage(
        result.message ||
          (action === "register"
            ? "Your details are saved."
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
  const registrationOpen = Boolean(booking && !booking.approved && !booking.registrationExpired);
  const canEditAct = details?.isContact && registrationOpen;
  const lineupFull = Boolean(booking?.performance && remaining === 0);
  const canStartRegistration = details && registrationOpen &&
    !details.registered && (!details.isContact || !details.sharedPath);
  // A new musician can register straight from the shared link; changing existing details
  // still needs the private email link.
  const directRegistration = Boolean(registrationOpen && !verification &&
    !details?.isContact && !details?.registered && !lineupFull);
  const showMusicianForm = Boolean(registrationOpen &&
    ((verification && (!lineupFull || details?.registered)) || directRegistration));
  const showVerificationForm = canStartRegistration && !verification;
  const hasPromotion = Boolean(
    details?.promotion?.bio ||
      details?.promotion?.photoUrl ||
      details?.promotion?.website,
  );
  const times = booking?.performance ?? booking?.slot;
  const needsShow = Boolean(canEditAct && booking && !booking.performance);
  const canShare = Boolean(canEditAct && details?.sharedPath && !lineupFull);
  const progress = booking && (booking.performance
    ? `${booking.registered} of ${booking.expectedMembers} ${booking.expectedMembers === 1 ? "musician" : "musicians"} registered`
    : `${booking.registered} ${booking.registered === 1 ? "musician" : "musicians"} registered`);
  const shareAction = <button type="button" ref={shareButton} className={needsShow ? "desk-soft" : "calm-primary"} onClick={() => void shareMusicianLink()}>
    Share the musician link</button>;
  const musicianForm = details && booking && (<>
                {showMusicianForm && (
                  <GuestSteps
                    heading={details.registered ? "Confirm or update your details" : "Your musician details"}
                    headingId="musician-details"
                    busy={busy}
                    onSubmit={(e) => void submit(e, "register")}
                    submit={busy ? "Saving…" : details.registered ? "Save updated details" : "Register me for this booking"}
                    steps={[{
                      name: "You", title: "About you", review: reviewPerson,
                      children: <div className="desk-fields">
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
                    </div>,
                    }, {
                      name: "Payment", title: "How you are paid", review: reviewPayment(details.masked),
                      hint: <>Used to pay you by bank transfer and to report your fee. The band can’t see it.
                        {!booking.venueFee && booking.fee > 0 && <> Fee per musician: {money(booking.fee)}.</>}</>,
                      children: <>
                        <div className="desk-fields"><TaxFields profile={details.profile} maskedCpr={details.masked?.cpr} /></div>
                        {/* Musicians are paid by bank transfer only. */}
                        <input type="hidden" name="preferredPaymentType" value="Bank transfer" />
                        <BankFields masked={details.masked} />
                      </>,
                    }, { name: "Check", title: "Check and send", children: <PrivacyNotice venue={details.venue} kind="musician" /> }]}
                  />
                )}
  </>);
  return (
    <main className="guest-page">
      <ViewportTheme />
      {fieldMessage}
      <GuestStage picture={booking?.picture} label={venue?.name} title={expired ? "Registration closed" : booking?.act || (error ? "We can’t open this page" : "Booking details")}
        actions={details && booking && (needsShow || canShare) ? <>
          {canShare && shareAction}
          {needsShow && <button type="button" className="calm-primary" onClick={() => openActEditor("schedule")}>Add show details</button>}
        </> : undefined}>
        {!details && !error && !expired && <p role="status">Opening booking…</p>}
        {booking && <p><time dateTime={booking.date}>{dateLabel}</time>{times && <>, {times.start} to {times.end}</>}</p>}
        {booking && <p>{!details?.isContact && showMusicianForm && !details?.registered ? "Join the lineup. " : ""}{progress}</p>}
      </GuestStage>
      <div ref={notice} className="guest-notice">
        {error && <p className="error" role="alert">{error}</p>}
        {message && <p className="banner" role="status">{message}</p>}
      </div>
      {details && booking && venue && (
        <div className="guest-split">
          <div className="guest-work">
            {!details.isContact && musicianForm}
            {!details.isContact && registrationOpen && (details.registered || lineupFull) && !showMusicianForm && (
              <section className="desk-card guest-note" aria-labelledby="guest-registration-title">
                <h2 id="guest-registration-title">{details.registered ? "You are registered" : "The lineup is complete"}</h2>
                <p>{details.registered
                  ? artistNextStep({ hasSchedule: Boolean(booking.performance), registrationClosed: false, registered: true }).detail
                  : "Already registered? Ask for a private link by email to review your details. If you still need a place in the lineup, write to your band contact."}</p>
              </section>
            )}
            {canEditAct && details.sharedPath && (
              <section className="desk-card guest-invite" aria-labelledby="guest-invite-title">
                <h2 id="guest-invite-title">Lineup <span>{booking.performance ? `${booking.registered} of ${booking.expectedMembers}` : booking.registered}</span></h2>
                <p>{lineupFull ? "Everyone is registered. Change the lineup size under show details if someone else is joining."
                  : "Send one link to the whole band. Each musician adds their own contact and payment details."}</p>
                {showManualLink && (
                  <label className="guest-link">
                    Link to copy
                    <input readOnly value={typeof location === "undefined"
                      ? details.sharedPath
                      : new URL(details.sharedPath, location.origin).href}
                      onFocus={(event) => event.currentTarget.select()} />
                  </label>
                )}
                {!lineupFull && <SignUpCode path={details.sharedPath} />}
                {copyMessage && <p className="guest-copied" role="status">{copyMessage}</p>}
                <ul>
                  {(details.members ?? []).map((member, index) => (
                    <li key={index}><strong>{member.name}</strong>
                      <span className="desk-pill" data-kind={member.signed ? "done" : undefined}><StatusMark kind={member.signed ? "done" : "wait"} />{member.signed ? "Signed" : "Registered"}</span></li>
                  ))}
                  {booking.performance && remaining > 0 && <li data-pending>
                    <span>{remaining} more {remaining === 1 ? "musician" : "musicians"}</span><span>Not yet</span>
                  </li>}
                </ul>
                {!lineupFull && !verification && !details.registered && (
                  <a className="desk-soft" href={details.sharedPath}>I’m playing too, add my details</a>
                )}
              </section>
            )}
            {canEditAct && (
                  <details
                    className="sign-more desk-card guest-editor"
                    ref={editor}
                  >
                    <summary>Show details<span>{booking.performance ? "Edit" : "Fill in"}</span></summary>
                    <form
                      className="guest-form"
                      onSubmit={(e) => void submit(e, "act")}
                      onInvalidCapture={onInvalid}
                    >
                      <ArtistPerformanceFields
                        contact
                        slot={booking.slot}
                        value={booking.performance}
                      />
                      <fieldset className="form-fieldset">
                        <legend>Lineup</legend>
                        <div className="desk-fields">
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
                        className="guest-optional"
                        ref={promotionEditor}
                      >
                        <summary>
                          Promotion <span>optional</span>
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
                        <div className="desk-fields">
                          <label>
                            Link to more press photos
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
                      <button className="calm-primary" disabled={busy}>
                          {busy ? "Saving…" : "Save show details"}
                        </button>
                    </form>
                  </details>
                )}
            {details.isContact && musicianForm}
            {showVerificationForm && (
                    <details className="sign-more desk-card" ref={verificationEditor}>
                      <summary>
                        {details.isContact ? "Get a private link" : "Already registered?"}<span>Email me a link</span>
                      </summary>
                      <form
                        className="guest-form"
                        onSubmit={(e) => void submit(e, "verify")}
                        onInvalidCapture={onInvalid}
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
                        <button className="calm-primary" disabled={busy}>Email me a private link</button>
                      </form>
                    </details>
                  )}
            <WhatsLeft booking={booking} isContact={details.isContact} registered={details.registered} />
            {details.canAddPicture && <section className="desk-card guest-picture" aria-labelledby="band-picture-title">
              <h2 id="band-picture-title">Your picture</h2>
              <BandPictureEditor picture={booking.picture} onSave={savePicture}
                note="Shown to the venue and your musicians, and in emails about this show. The venue can use it to promote the show, so choose one you have the rights to." />
            </section>}
            {canEditAct && booking.performance && !hasPromotion && (
              <button type="button" className="desk-soft guest-promo" onClick={() => openActEditor("promotion")}>Add a bio or website for the venue’s promotion</button>
            )}
            {!registrationOpen && <p className="desk-card guest-note">
              {details.isContact ? "Registration is closed. For any changes, write to " : "Need help? Write to "}
              <a href={"mailto:" + details.venue.email}>{details.venue.email}</a>.
            </p>}
          </div>
          <aside className="guest-side" aria-label="Agreed booking details">
            <ShowPlan booking={booking} venue={venue} isContact={details.isContact} ticketPrice={details.ticketPrice} />
          </aside>
        </div>
      )}
    </main>
  );
}
