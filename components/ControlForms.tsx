"use client";
import { StageArt } from "./StageArt";
import TaxFields from "./TaxFields";
import { useState, type FormEvent, type ReactNode } from "react";
import { bandKey, money, net, tariff, today, type ClientWorkspace, type Musician, type Payment, type Venue } from "@/lib/model";

import { DayCardContent } from "./DayCard";
import { BankFields } from "./BankFields";
import { RevealSensitive, type SensitiveDetails } from "./RevealSensitive";
import { PaymentContractFields } from "./Contract";

export function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}
export async function request(url: string, body?: object) {
  const response = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || "Try again.");
  return result;
}
export const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).map(part => part[0]).filter((_, index, all) => index === 0 || index === all.length - 1).join("").toUpperCase();

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label>
      {label}
      {children}
    </label>
  );
}

export const paymentDate = new Intl.DateTimeFormat("en-DK", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function Payments({
  rows,
  onVoid,
  refundLedger,
  onLinkRefund,
  busy,
}: {
  rows: Payment[];
  onVoid?: (payment: Payment) => void;
  refundLedger?: Payment[];
  onLinkRefund?: (id: string, originalPaymentId: string) => void;
  busy?: boolean;
}) {
  if (!rows.length) return <p className="compact-empty">No payments recorded.</p>;
  if (onVoid) return (
    <ul className="payment-groups payment-history-cards">
      {rows.map((payment) => (
        <li key={payment.id}>
          <details className="calendar-day payment-booking">
            <summary className="calendar-day-title payment-booking-summary">
              <DayCardContent date={payment.paidOn} title={payment.name}
                meta={payment.voidReason ? "Voided" : payment.kind === "Refund" ? "Refund" : payment.band || "Payment"}
                aside={<strong className={payment.voidReason ? "payment-booking-amount void-amount" : "payment-booking-amount"}>
                  {money(payment.voidReason ? payment.amount : net(payment))}
                </strong>} />
            </summary>
            <div className="payment-record payment-history-record">
              {payment.voucher && <p><strong>Voucher:</strong> {payment.voucher}</p>}
              {payment.band && <p><strong>Band:</strong> {payment.band}</p>}
              {payment.reference && <p><strong>Reference:</strong> {payment.reference}</p>}
              {refundLedger && onLinkRefund && !payment.voidReason && payment.kind === "Refund" &&
                (payment.originalPaymentId
                  ? <p>Original payment linked</p>
                  : <form onSubmit={event => {
                      const data = fields(event);
                      if (typeof data.originalPaymentId === "string") onLinkRefund(payment.id, data.originalPaymentId);
                    }}>
                      <RefundPaymentSelect payments={refundLedger} musicianId={payment.musicianId} asOf={payment.paidOn} />
                      <button type="submit" className="secondary" disabled={busy}>Link refund</button>
                    </form>)}
              {payment.voidReason ? <p><strong>Void reason:</strong> {payment.voidReason}</p>
                : <button type="button" className="action-danger-quiet" onClick={() => onVoid(payment)}
                    aria-label={"Void payment for " + payment.name}>Void payment</button>}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
  return (
    <ul className="payment-list">
      {rows.map((payment) => (
        <li className="payment-row" key={payment.id}>
          <div>
            <strong>{payment.name}</strong>
            {payment.band && <small>{payment.band}</small>}
            {payment.voidReason && (
              <small>Voided</small>
            )}
            {!payment.voidReason && payment.kind === "Refund" && (
              <small>Refund</small>
            )}
          </div>
          <div className="payment-value">
            <strong className={payment.voidReason ? "void-amount" : undefined}>
              {money(payment.voidReason ? payment.amount : net(payment))}
            </strong>
            <time dateTime={payment.paidOn}>
              {paymentDate.format(new Date(payment.paidOn + "T12:00:00Z"))}
            </time>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function RefundPaymentSelect({ payments, musicianId, asOf, selected, onChange }: {
  payments: readonly Payment[];
  musicianId: string;
  asOf?: string;
  selected?: string;
  onChange?: (id: string) => void;
}) {
  const available = payments.filter(payment => payment.kind === "Payment" && !payment.voidReason &&
    payment.musicianId === musicianId && (!asOf || payment.paidOn <= asOf))
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  return <Field label="Original payment">
    <select name="originalPaymentId" required value={selected} defaultValue={selected === undefined ? "" : undefined}
      onChange={onChange ? event => onChange(event.target.value) : undefined}>
      <option value="">{available.length ? "Select a payment" : "No original payments available"}</option>
      {available.map(payment => <option key={payment.id} value={payment.id}>
        {payment.paidOn} · {payment.band || "Payment"} · {money(payment.amount)}
      </option>)}
    </select>
  </Field>;
}

export function PaymentForm({
  workspace,
  database,
  busy,
  save,
}: {
  workspace: ClientWorkspace;
  database: boolean;
  busy: boolean;
  save: (p: object) => void;
}) {
  const bands = new Map<
    string,
    { name: string; members: ClientWorkspace["musicians"] }
  >();
  for (const musician of workspace.musicians) {
    const key = bandKey(musician.band);
    if (!key) continue;
    const group = bands.get(key);
    if (group) group.members.push(musician);
    else bands.set(key, { name: musician.band.trim(), members: [musician] });
  }
  const [selected, setSelected] = useState(workspace.musicians[0]?.id || "");
  const [band, setBand] = useState(workspace.musicians[0]?.band || "");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState(() => String(tariff(today()) / 100));
  const [id] = useState(() => crypto.randomUUID());
  const [entryKind, setEntryKind] = useState("Payment");
  const [sendContract, setSendContract] = useState(true);
  const [originalPaymentId, setOriginalPaymentId] = useState("");
  const group = selected.startsWith("band:")
    ? bands.get(selected.slice(5))
    : undefined;
  const linkedRefund = database && !group && entryKind === "Refund";
  const original = linkedRefund ? workspace.payments.find(p => p.id === originalPaymentId) : undefined;
  const amountInOre = Math.round(Number(amount) * 100);
  const withContract =
    sendContract && (Boolean(group) || entryKind === "Payment");
  const recipients =
    group?.members ?? workspace.musicians.filter(({ id }) => id === selected);
  return (
    <>
            {!workspace.musicians.length ? (
        <p>A musician must complete the registration form first.</p>
      ) : (
        <form
          onSubmit={(event) => {
            const data = fields(event);
            const { returnBy, organizerSigner, accepted, ...payment } = data;
            const values = {
              ...payment,
              id,
              amount: amountInOre,
              contract: withContract
                ? {
                    returnBy,
                    organizerSigner,
                    accepted,
                  }
                : undefined,
            };
            save(
              group
                ? {
                    ...values,
                    target: "band",
                    band: group.name,
                    memberIds: group.members.map(({ id }) => id),
                    kind: "Payment",
                  }
                : { ...values, musicianId: selected },
            );
          }}
        >
          <Field label="Payee">
            <select
              value={selected}
              onChange={(event) => {
                const next = event.target.value;
                setSelected(next);
                setOriginalPaymentId("");
                setBand(
                  workspace.musicians.find(({ id }) => id === next)?.band || "",
                );
              }}
            >
              <optgroup label="Musicians">
                {workspace.musicians.map((musician) => (
                  <option value={musician.id} key={musician.id}>
                    {musician.name}
                  </option>
                ))}
              </optgroup>
              {bands.size > 0 && (
                <optgroup label="Bands">
                  {Array.from(bands, ([key, band]) => (
                    <option value={"band:" + key} key={key}>
                      {band.name} ({band.members.length})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </Field>
          {linkedRefund && <RefundPaymentSelect payments={workspace.payments} musicianId={selected}
            selected={originalPaymentId} onChange={setOriginalPaymentId} />}
          <div className="grid">
            <Field label={group ? "Amount per member (DKK)" : "Amount (DKK)"}>
              <input
                required
                type="number"
                min="0.01"
                max="1000000"
                step="0.01"
                name="amount"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </Field>
            <input type="hidden" name="paymentType" value="Bank transfer" />
            <Field label="Date paid">
              <input
                name="paidOn"
                type="date"
                required
                defaultValue={today()}
              />
            </Field>
            {!group && (
              <Field label="Band">
                <input
                  name="band"
                  value={original?.band ?? band}
                  readOnly={linkedRefund}
                  onChange={(event) => setBand(event.target.value)}
                />
              </Field>
            )}
            <Field label="Performance date">
              <input
                name="performedOn"
                type="date"
                required
                value={original?.performedOn ?? date}
                readOnly={linkedRefund}
                onChange={(event) => {
                  const next = event.target.value;
                  if (amountInOre === tariff(date))
                    setAmount(String(tariff(next) / 100));
                  setDate(next);
                }}
              />
            </Field>
            <Field label="Payment reference">
              <input
                name="reference"
                defaultValue={workspace.venue.reference}
              />
            </Field>
            {!group && (
              <Field label="Entry type">
                <select
                  name="kind"
                  value={entryKind}
                  onChange={(event) => setEntryKind(event.target.value)}
                >
                  <option>Payment</option>
                  <option>Refund</option>
                </select>
              </Field>
            )}
          </div>
          <Field label="Notes (optional)">
            <textarea name="notes" rows={2} />
          </Field>
          {entryKind === "Payment" && tariff(date) > 0 && (
            <p className="fine">
              DMF reference · {money(tariff(date))} per musician
            </p>
          )}
          {group && (
            <div className="band-total">
              <p>{group.members.map(({ name }) => name).join(", ")}</p>
              <strong>
                {group.members.length} × {money(amountInOre)} ={" "}
                {money(group.members.length * amountInOre)}
              </strong>
            </div>
          )}
          {(group || entryKind === "Payment") && (
            <label className="check">
              <input
                type="checkbox"
                checked={sendContract}
                onChange={(event) => setSendContract(event.target.checked)}
              />{" "}
              Email a contract for signing
            </label>
          )}
          {withContract && (
            <>
              <p className="fine">
                Send to {recipients.map(({ email }) => email).join(", ")}. The
                contract uses the performance date and fee entered above.
              </p>
              <PaymentContractFields />
            </>
          )}
          <button disabled={busy || (linkedRefund && !original)}>
            {busy
              ? "Saving…"
              : withContract
                ? "Save and send contract"
                : group
                  ? "Save band payment"
                  : "Save payment"}
          </button>
        </form>
      )}
    </>
  );
}

export function MusicianEditor({
  profile,
  masked,
  busy,
  save,
  remove,
  restore,
}: {
  profile: Omit<Musician, "cpr" | "account" | "registration">;
  masked?: SensitiveDetails;
  busy: boolean;
  save: (profile: object) => void;
  remove: () => void;
  restore: () => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (profile.deletedAt)
    return (
      <>
                <p>{profile.name}</p>
        <p className="fine">
          Restore this musician to make them available in the active musician
          list.
        </p>
        <button disabled={busy} onClick={restore}>
          {busy ? "Restoring…" : "Restore musician"}
        </button>
      </>
    );
  return (
    <form
      onSubmit={(event) =>
        save({ cpr: "", cvr: profile.cvr, ...fields(event) })
      }
    >
            <div className="grid">
        <Field label="Legal name">
          <input
            name="name"
            defaultValue={profile.name}
            required
            minLength={2}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            name="email"
            defaultValue={profile.email}
            required
          />
        </Field>
        <Field label="Phone">
          <input type="tel" name="phone" defaultValue={profile.phone} />
        </Field>
        <Field label="Band">
          <input name="band" defaultValue={profile.band} />
        </Field>
        <Field label="Full address">
          <input
            name="address"
            defaultValue={profile.address}
            required
            minLength={5}
          />
        </Field>
        <TaxFields profile={profile} maskedCpr={masked?.cpr} venueSide />
      </div>
      {/* Musicians are paid by bank transfer only. */}
      <input type="hidden" name="preferredPaymentType" value="Bank transfer" />
      <BankFields masked={masked} />
      {masked && Object.values(masked).some(Boolean) && (
        <RevealSensitive
          target={{ musicianId: profile.id }}
          keys={["cpr", "registration", "account", "iban", "mobilePayNumber"]}
        />
      )}
      <button disabled={busy}>{busy ? "Saving…" : "Save musician"}</button>
      <div className="booking-form">
        {confirmDelete ? (
          <>
            <p>Delete {profile.name} from the active musician list?</p>
            <p className="fine">
              Bookings, contracts and payment history are retained. You can
              restore the musician under Show deleted musicians.
            </p>
            <div className="row">
              <button type="button" className="action-danger" disabled={busy} onClick={remove}>
                Confirm delete
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            className="action-danger-quiet"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Delete musician
          </button>
        )}
      </div>
    </form>
  );
}

const venueFields = [
  ["name", "Venue name"],
  ["legalName", "Legal organizer name"],
  ["address", "Full address"],
  ["cvr", "CVR"],
  ["email", "Email"],
  ["phone", "Phone"],
  ["reference", "Default payment reference"],
] as const;

export function VenueForm({
  venue,
  busy,
  save,
  calm = false,
}: {
  venue: Venue;
  busy: boolean;
  save: (v: Venue) => void;
  /** The Control center layout: what the contracts show on the left, the form beside it. */
  calm?: boolean;
}) {
  const details = venueFields.map(([key, label]) => (
    <Field key={key} label={label}>
      <input
        name={key}
        defaultValue={venue[key]}
        required={!["phone", "reference"].includes(key)}
        type={key === "email" ? "email" : "text"}
        pattern={key === "cvr" ? "[0-9]{8}" : undefined}
      />
    </Field>
  ));
  const seNumber = <Field label="SE number (optional)">
    <input
      name="seNumber"
      defaultValue={venue.seNumber}
      inputMode="numeric"
      pattern="[0-9]{8}"
    />
    <small className="field-hint">
      Used as the payer on the monthly eIndkomst file. Leave empty to use the CVR.
    </small>
  </Field>;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const values = fields(event);
    save({ ...values, collectCpr: venue.collectCpr } as Venue);
  };
  if (calm) return (
    <div className="venue-split">
      <article className="today-stage" aria-labelledby="venue-title">
        <StageArt scene="venue" />
        <p className="stage-when desk-glass">Shown on contracts</p>
        <div className="stage-panel desk-glass"><div>
          <h2 id="venue-title">{venue.name || "Your venue"}</h2>
          <p>{venue.legalName}{venue.cvr && `, CVR ${venue.cvr}`}</p>
          <p>{venue.address}</p>
        </div></div>
      </article>
      <form className="venue-cards" onSubmit={submit}>
        <section className="desk-card desk-form" aria-labelledby="venue-details">
          <h2 id="venue-details">Organiser details</h2>
          <div className="desk-fields">{details}</div>
        </section>
        <section className="desk-card desk-form" aria-labelledby="venue-tax">
          <h2 id="venue-tax">Tax reporting</h2>
          <div className="desk-fields">{seNumber}</div>
        </section>
        <button type="submit" className="calm-primary" disabled={busy}>{busy ? "Saving…" : "Save venue details"}</button>
      </form>
    </div>
  );
  return (
    <form className="panel venue-form" onSubmit={submit}>
      <h2>Organiser details</h2>
      <div className="grid">{details}</div>
      <h2>Tax reporting</h2>
      <div className="grid">{seNumber}</div>
      <button disabled={busy}>{busy ? "Saving…" : "Save venue details"}</button>
    </form>
  );
}
