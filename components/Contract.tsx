"use client";


import { venueConditions, venueConditionsVersion, venueDataProtection } from "@/lib/contract-conditions";
import {
  dmfConditionsVersion,
  longDate,
  originalDmfPdf,
  money,
  today,
  type ArtistPerformance,
  type ContractOffer,
  type SignedContract,
} from "@/lib/model";

export function ContractLink() {
  return (
    <a href={originalDmfPdf} target="_blank" rel="noreferrer">
      View the original DMF standard contract (Danish)
    </a>
  );
}

/** The venue's own terms, word for word as printed in the PDF. */
export function ContractConditions() {
  return (
    <section className="contract-conditions">
      <h3>Conditions</h3>
      <ol>
        {venueConditions.map(([name, body]) => (
          <li key={name}>
            <strong>{name}.</strong> {body}
          </li>
        ))}
      </ol>
      <h3>Data protection</h3>
      {venueDataProtection.map((body) => (
        <p key={body}>{body}</p>
      ))}
    </section>
  );
}

export function ContractPdfLink({ href, label = "Open the contract as a PDF" }: { href: string; label?: string }) {
  return (
    <p>
      <a href={href} target="_blank" rel="noreferrer">
        {label}
      </a>
    </p>
  );
}

function DmfConditions() {
  return (
    <section className="contract-conditions">
      <h3>Conditions</h3>
      <ul>
        <li>Cancellation cannot take place.</li>
        <li>If the event is open to the public, the venue pays Koda.</li>
        <li>
          No sound or video recording of the performance without prior written
          agreement.
        </li>
      </ul>
      {/* Pending legal review by DMF or the venue's lawyer. */}
      <p>
        This agreement follows the original Danish DMF Standardkontrakt. The
        Danish original prevails if the two differ.
      </p>
    </section>
  );
}

export function PaymentContractFields() {
  return (
    <fieldset className="form-fieldset">
      <legend>Contract to sign</legend>
      <details className="quiet-disclosure">
        <summary>Read the contract conditions</summary>
        <ContractConditions />
      </details>
      <div className="grid">
        <label>
          Signing deadline
          <input name="returnBy" type="date" min={today()} required />
        </label>
      </div>
      <label>
        Organiser signature · type your full name
        <input name="organizerSigner" required minLength={2} maxLength={300} />
      </label>
      <label className="check">
        <input name="accepted" type="checkbox" required /> I agree to the contract
        conditions and sign for the organizer.
      </label>
    </fieldset>
  );
}

export function ArtistPerformanceFields({
  value,
  contact = false,
  slot,
}: {
  value?: Partial<ArtistPerformance>;
  contact?: boolean;
  /** Start and end set by the venue; shown read-only and submitted unchanged. */
  slot?: { start: string; end: string };
}) {
  return (
    <fieldset className="form-fieldset">
      <legend>Performance details</legend>
      <div className="grid">
        {slot ? (
          <>
            <input type="hidden" name="start" value={slot.start} />
            <input type="hidden" name="end" value={slot.end} />
            <p className="fine form-wide">
              On stage {slot.start}–{slot.end}
              {slot.end < slot.start && " (next day)"}. The venue sets these
              times; contact the venue to change them.
            </p>
          </>
        ) : (
          <>
            <label>
              Start time
              <input
                name="start"
                type="time"
                required
                defaultValue={value?.start}
              />
            </label>
            <label>
              End time
              <input name="end" type="time" required defaultValue={value?.end} />
            </label>
          </>
        )}
        {contact && (
          <label>
            Genre description
            <input name="genre" maxLength={300} defaultValue={value?.genre} />
          </label>
        )}
        <label>
          Number of sets
          <input
            name="sets"
            type="number"
            min={1}
            max={30}
            required
            defaultValue={value?.sets}
          />
        </label>
        <label>
          Minutes per set
          <input
            name="minutesPerSet"
            type="number"
            min={1}
            max={720}
            required
            defaultValue={value?.minutesPerSet}
          />
        </label>
      </div>
      {contact && (
        <label>
          Technical notes (optional)
          <textarea
            name="technicalNotes"
            maxLength={1000}
            rows={2}
            defaultValue={value?.technicalNotes}
          />
        </label>
      )}
      <label>
        Requests (optional)
        <textarea
          aria-label="Requests for venue technicians. Leave out personal details."
          name="requests"
          rows={2}
          maxLength={2000}
          defaultValue={value?.requests}
        />
      </label>
    </fieldset>
  );
}

function signedDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Copenhagen",
  }).format(new Date(value));
}

export function ContractTerms({
  offer,
  recordedPayment = false,
}: {
  offer: Omit<ContractOffer, "performerEmail">;
  recordedPayment?: boolean;
}) {
  const organizer = offer.organizer;
  const ownTerms = offer.conditionsVersion === venueConditionsVersion;
  return (
    <>
      {!ownTerms && (
        <p>
          <ContractLink />
        </p>
      )}
      <dl className="contract-terms">
        <dt>Organiser</dt>
        <dd>
          {organizer.legalName}
          <br />
          {organizer.address}
          <br />
          CVR {organizer.cvr}
          <br />
          {organizer.email}
          {organizer.phone && <> · {organizer.phone}</>}
        </dd>
        <dt>Venue</dt>
        <dd>
          {organizer.name} · {organizer.address}
        </dd>
        {offer.bookingAct && (
          <>
            <dt>Act</dt>
            <dd>
              {offer.bookingAct}
              {offer.bookedMusicians
                ? ` · ${offer.bookedMusicians} ${offer.bookedMusicians === 1 ? "musician" : "musicians"}`
                : ""}
            </dd>
          </>
        )}
        <dt>Performance</dt>
        <dd>
          {longDate(offer.performanceDate)}
          {offer.start && offer.end && (
            <>
              {" "}
              · {offer.start}–{offer.end}
            </>
          )}
          {offer.start &&
            offer.end &&
            offer.end < offer.start &&
            " (ends next day)"}
          <br />
          {offer.sets && offer.minutesPerSet ? (
            <>
              {offer.sets} × {offer.minutesPerSet} min
            </>
          ) : (
            "Artist supplies performance details when signing."
          )}
        </dd>
        {offer.getIn && (
          <>
            <dt>Get-in</dt>
            <dd>{offer.getIn}</dd>
          </>
        )}
        {offer.genre && (
          <>
            <dt>Genre</dt>
            <dd>{offer.genre}</dd>
          </>
        )}
        {(offer.soundcheck || offer.soundcheckRequired) && (
          <>
            <dt>Soundcheck</dt>
            <dd>{offer.soundcheck || offer.soundcheckRequired}</dd>
          </>
        )}
        <dt>Fee</dt>
        <dd>{money(offer.fee)}</dd>
        <dt>{recordedPayment ? "Payment date" : "Payment"}</dt>
        <dd>
          {recordedPayment
            ? offer.payOn ? longDate(offer.payOn) : "First working day after the performance"
            : (offer.paymentType || "Bank transfer") +
              " " +
              (offer.payOn ? "on " + longDate(offer.payOn) : "on the first working day after the performance")}
        </dd>
        {offer.requests && (
          <>
            <dt>{ownTerms ? "Requests (wishes, not agreed terms)" : "Requests"}</dt>
            <dd>{offer.requests}</dd>
          </>
        )}
        {recordedPayment && offer.paymentType && (
          <>
            <dt>Payment type</dt>
            <dd>{offer.paymentType}</dd>
          </>
        )}
        <dt>Sign by</dt>
        <dd>{longDate(offer.returnBy)}</dd>
        {offer.specialTerms && (
          <>
            <dt>Special agreements</dt>
            <dd>{offer.specialTerms}</dd>
          </>
        )}
        <dt>Organiser signed</dt>
        <dd>
          {offer.organizerSignedAt ? (
            <>
              {offer.organizerSigner}
              <br />
              {signedDate(offer.organizerSignedAt)} (Copenhagen time)
            </>
          ) : (
            "Awaiting venue signature after the show"
          )}
        </dd>
      </dl>
      {offer.conditionsVersion === dmfConditionsVersion && <DmfConditions />}
      {ownTerms && <ContractConditions />}
    </>
  );
}

export function ContractReceipt({
  contract,
  inDialog = false,
  pdfHref,
}: {
  contract: SignedContract;
  inDialog?: boolean;
  pdfHref?: string;
}) {
  const ownTerms = contract.offer.conditionsVersion === venueConditionsVersion;
  return (
    <article className="contract-receipt">
      <header className={inDialog ? "workspace-dialog-heading" : undefined}>
      <h2 id={inDialog ? "workspace-dialog-title" : undefined} tabIndex={inDialog ? -1 : undefined}>
        {contract.offer.organizerSignedAt
          ? ownTerms ? "Signed contract" : "Signed DMF contract"
          : "Musician signature recorded"}
      </h2>
      <p className="fine contract-id">Contract ID {contract.id}</p>
      </header>
      <ContractTerms
        offer={contract.offer}
        recordedPayment={Boolean(contract.paymentId)}
      />
      <dl className="contract-terms">
        <dt>Musician</dt>
        <dd>
          {contract.performer.name}
          <br />
          {contract.performer.address}
          <br />
          {contract.performer.email}
          {contract.performer.phone && <> · {contract.performer.phone}</>}
        </dd>
        {contract.performer.band && (
          <>
            <dt>Band</dt>
            <dd>{contract.performer.band}</dd>
          </>
        )}
        {contract.performer.cvr && (
          <>
            <dt>CVR</dt>
            <dd>{contract.performer.cvr}</dd>
          </>
        )}
        <dt>Musician signed</dt>
        <dd>
          {contract.performerSigner}
          <br />
          {signedDate(contract.performerSignedAt)} (Copenhagen time)
        </dd>
      </dl>
      {ownTerms && pdfHref ? (
        <a className="secondary print-contract" href={pdfHref} target="_blank" rel="noreferrer">
          Open as PDF
        </a>
      ) : (
        <button
          className="secondary print-contract"
          onClick={() => window.print()}
        >
          Print or save as PDF
        </button>
      )}
    </article>
  );
}
