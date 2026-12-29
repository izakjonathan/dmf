"use client";

import { amountHint, parseKroner } from "@/lib/amount";
import { deviceName } from "@/lib/device-name";
import { useState, type FormEvent } from "react";
import { bookingChangeBlocker, bookingHasTicketSales, bookingTicketPrice, nextPaymentDay } from "@/lib/booking-changes";
import { date, longDate, today } from "@/lib/model";
import { bookingSlot, type Booking } from "@/lib/bookings";

/** A kroner amount written the Danish way. The browser holds the form back while it can't be read. */
function AmountInput({ min, defaultValue, ...props }: { name: string; min: number; required?: boolean; readOnly?: boolean; defaultValue: number | string }) {
  return <input type="text" inputMode="decimal" maxLength={20} {...props} defaultValue={String(defaultValue).replace(".", ",")}
    onChange={(event) => {
      const { value } = event.target;
      const amount = parseKroner(value);
      event.target.setCustomValidity(!value.trim() ? "" : amount === null ? amountHint
        : amount < min ? "Enter an amount above 0 kr." : amount > 100_000_000 ? "Enter at most 1.000.000 kr." : "");
    }} />;
}

function ChangeReason({ notice }: { notice: string }) {
  return <>
    <label>Recorded by<input name="by" required minLength={2} maxLength={300} defaultValue={deviceName()} /></label>
    <label>Reason for venue records<textarea name="reason" rows={2} required minLength={5} maxLength={500} /></label>
    <label className="booking-change-check"><input type="checkbox" name="notify" />{notice}</label>
  </>;
}

export function BookingChangeForm({ booking, busy, onChange, inline = false }: {
  booking: Booking;
  busy: boolean;
  onChange: (action: "amendBooking" | "cancelBooking", data: object) => void;
  inline?: boolean;
}) {
  const [day, setDay] = useState(booking.date);
  const [due, setDue] = useState(booking.dueOn);
  const blocker = bookingChangeBlocker(booking);
  const ticketSales = bookingHasTicketSales(booking);
  const ticketPrice = bookingTicketPrice(booking);
  const performance = bookingSlot(booking);
  const originalDay = date.safeParse(booking.date).success ? booking.date : today();
  const earliest = originalDay < today() ? originalDay : today();

  function submit(event: FormEvent<HTMLFormElement>, action: "amendBooking" | "cancelBooking") {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    const common = { version: booking.version, by: value("by"), reason: value("reason"), notify: form.has("notify") };
    if (action === "cancelBooking") {
      onChange(action, { ...common, confirmed: form.has("confirmed") });
      return;
    }
    const start = value("start");
    const end = value("end");
    const schedule = performance && (start !== performance.start || end !== performance.end)
      ? { start, end, expectedStart: performance.start, expectedEnd: performance.end } : undefined;
    onChange(action, {
      ...common, act: value("act"), date: day, dueOn: due, fee: parseKroner(value("fee")),
      contactName: value("contactName"), contactEmail: value("contactEmail"), contactPhone: value("contactPhone"),
      ticketPrice: !ticketSales && value("ticketPrice") !== "" ? parseKroner(value("ticketPrice")) : undefined,
      schedule,
    });
  }

  const editor = <>
      <p className="fine">Saving changes reopens approval and replaces the registration links. Previously signed contracts remain available in the records.</p>
      <form className="booking-change-form" onSubmit={event => submit(event, "amendBooking")}>
        <label>Artist or band<input name="act" defaultValue={booking.act} required maxLength={300} /></label>
        <div className="booking-change-grid">
          <label>Performance date<input type="date" name="date" required min={earliest} value={day} readOnly={ticketSales} onChange={event => {
            const next = event.target.value;
            setDay(next);
            if (next === booking.date) setDue(booking.dueOn);
            else if (date.safeParse(next).success) setDue(nextPaymentDay(next));
          }} /></label>
          <label>Payment due<input type="date" name="dueOn" required min={day} value={due} onChange={event => setDue(event.target.value)} /></label>
          {performance && <>
            <label>Start time<input type="time" name="start" required defaultValue={performance.start} /></label>
            <label>End time<input type="time" name="end" required defaultValue={performance.end} /></label>
          </>}
          <label>Fee per musician (DKK)<AmountInput name="fee" required min={1} defaultValue={booking.fee > 0 ? booking.fee / 100 : ""} /></label>
          <label>Ticket price (DKK)<AmountInput name="ticketPrice" min={0} readOnly={ticketSales} defaultValue={ticketPrice ?? ""} /></label>
        </div>
        <label>Booking contact<input name="contactName" defaultValue={booking.contactName ?? ""} required maxLength={300} /></label>
        <div className="booking-change-grid">
          <label>Contact email<input type="email" name="contactEmail" defaultValue={booking.contactEmail} required maxLength={254} /></label>
          <label>Contact phone<input type="tel" name="contactPhone" defaultValue={booking.contactPhone ?? ""} maxLength={50} /></label>
        </div>
        <ChangeReason notice="Email the updated booking to the current contact and registered musicians" />
        <button type="submit" className="action-primary" disabled={busy}>Save booking changes</button>
      </form>
  </>;

  return <>
    {blocker ? <p>{blocker}</p> : <>
      {inline ? <details className="booking-tool-secondary quiet-disclosure">
        <summary>Edit booking</summary>
        {editor}
      </details> : editor}
      {ticketSales ? <p className="fine">Reconcile recorded ticket sales before changing the performance date or ticket price, or cancelling.</p>
        : <details className="booking-tool-secondary quiet-disclosure">
          <summary>Cancel this booking</summary>
          <form className="booking-change-form" onSubmit={event => submit(event, "cancelBooking")}>
            <p className="fine">Cancellation closes registration and outstanding signing requests.</p>
            <ChangeReason notice="Email the cancellation to the current contact and registered musicians" />
            <label className="booking-change-check"><input type="checkbox" name="confirmed" required />Confirm cancellation</label>
            <button type="submit" className="secondary" disabled={busy}>Cancel booking</button>
          </form>
        </details>}
    </>}
    {Boolean(booking.changes?.length) && (inline ? <section className="booking-change-log">
      <h4>Change history</h4>
      <ChangeHistory changes={booking.changes} />
    </section> : <details className="booking-tool-secondary quiet-disclosure" open={Boolean(booking.cancelled)}>
      <summary>Change history</summary>
      <ChangeHistory changes={booking.changes} />
    </details>)}
  </>;
}

function ChangeHistory({ changes }: { changes: Booking["changes"] }) {
  return <ul className="booking-change-history">
        {changes?.slice().reverse().map(change => <li key={change.at + change.kind}>
          <strong>{change.kind === "cancellation" ? "Cancelled" : change.fields.join(", ")}</strong>
          {change.previousDate !== change.date && <span>{longDate(change.previousDate)} → {longDate(change.date)}</span>}
          <span>{change.by} · <time dateTime={change.at}>{longDate(change.at.slice(0, 10))}</time></span>
          <p>{change.reason}</p>
        </li>)}
    </ul>;
}
