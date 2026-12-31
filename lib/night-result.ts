import { z } from "zod";
import { bookingTicketPrice } from "./booking-change-rules.ts";
import type { Booking, BookingMember } from "./bookings.ts";
import { net } from "./basics.ts";
import { date, type Workspace } from "./model.ts";

/**
 * What one night brought in: ticket income plus bar sales, minus musician fees. All acts on the same date count
 * together, and a show past midnight belongs to the date of its booking. This is for the venue's own overview only:
 * no report to SKAT, the accountant or Copenhagen may read it. Every amount is in øre, without VAT.
 */

/** Concert tickets are sold with 25% VAT included. */
const ticketVatPercent = 25;

/** Where an amount came from. Only "manual" is built; the others are for a till. */
export type BarSource = "manual" | "ajour" | "upload";
export type BarSales = { amount: number; source: BarSource; by: string; at: string };

export type NightResult = {
  date: string;
  acts: string[];
  /** The night has not been yet, so there is no result, only the fees to expect. */
  upcoming: boolean;
  /** Tonight, until who played is recorded for every act. The fees are only expected, so the month does not count the night yet. */
  waiting: boolean;
  /** `entered` is false when nothing is known about any act yet, which is not the same as 0. */
  tickets: { amount: number; sold: number; freeEntry: boolean; entered: boolean };
  bar?: BarSales;
  fees: { amount: number; expected: boolean };
  result?: number;
  /** What still has to be filled in. A night without bar sales can be complete: they are optional. */
  missing: string[];
};

const active = (booking: Booking) => !booking.cancelled && !booking.tentative && !booking.retentionArchived;

/** The recorded payment after refunds, otherwise the fee in the contract, otherwise the fee of the booking. */
function memberFee(state: Workspace, booking: Booking, member: BookingMember) {
  const paid = member.paymentId ? state.payments.filter((payment) => !payment.voidReason && (payment.id === member.paymentId ||
    (payment.kind === "Refund" && payment.originalPaymentId === member.paymentId))) : [];
  if (paid.some((payment) => payment.kind === "Payment")) return paid.reduce((sum, payment) => sum + net(payment), 0);
  const agreed = state.contracts?.find((contract) => contract.id === member.contractId) ??
    state.invites.find((invite) => invite.id === member.contractId);
  return agreed?.offer?.fee ?? booking.fee;
}

function nightResult(state: Workspace, day: string, bookings: Booking[], today: string): NightResult {
  const upcoming = day > today;
  const missing: string[] = [];
  let tickets = 0, sold = 0, fees = 0, expected = false, entered = false;
  for (const booking of bookings) {
    const price = bookingTicketPrice(booking), count = booking.operations?.ticketsSold;
    sold += count ?? 0;
    if (price === 0 || (price !== undefined && count !== undefined)) entered = true;
    if (price === undefined) missing.push(`Ticket price for ${booking.act}`);
    else if (price > 0 && count === undefined) missing.push(`Tickets sold for ${booking.act}`);
    else if (price > 0) tickets += Math.round(Math.round(price * 100) * count! * 100 / (100 + ticketVatPercent));

    if (!booking.fee) missing.push(`Fee for ${booking.act}`);
    if (booking.confirmedAt) {
      for (const member of booking.members) if (member.attendance === "played") fees += memberFee(state, booking, member);
      if (booking.members.some((member) => member.attendance === "issue" && !member.exceptionResolution))
        missing.push(`An open question about who played with ${booking.act}`);
    } else {
      expected = true;
      fees += (booking.fee || 0) * Math.max(booking.expectedMembers || 0, booking.members.length);
      missing.push(`Who played with ${booking.act}`);
    }
  }
  const bar = state.barSales?.[day];
  return {
    date: day, acts: bookings.map((booking) => booking.act), upcoming, waiting: day === today && expected,
    tickets: { amount: tickets, sold, freeEntry: bookings.every((booking) => bookingTicketPrice(booking) === 0), entered },
    ...(bar && { bar }), fees: { amount: fees, expected },
    ...(!upcoming && { result: tickets + (bar?.amount ?? 0) - fees }),
    missing: upcoming ? [] : missing,
  };
}

const actsOn = (state: Workspace, day: string) => (state.bookings ?? []).filter((booking) => booking.date === day && active(booking));

export function resultOfNight(state: Workspace, day: string, today: string) {
  const bookings = actsOn(state, day);
  return bookings.length ? nightResult(state, day, bookings, today) : undefined;
}

/** The nights of a month up to tonight, newest first, and what the ones that are over add up to. */
export function resultsOfMonth(state: Workspace, month: string, today: string) {
  const days = [...new Set((state.bookings ?? []).filter((booking) => booking.date.startsWith(month + "-") && booking.date <= today && active(booking))
    .map((booking) => booking.date))].sort().reverse();
  const nights = days.map((day) => nightResult(state, day, actsOn(state, day), today));
  const counted = nights.filter((night) => !night.waiting);
  const add = (pick: (night: NightResult) => number) => counted.reduce((sum, night) => sum + pick(night), 0);
  return {
    month, nights,
    total: {
      tickets: add((night) => night.tickets.amount), bar: add((night) => night.bar?.amount ?? 0), fees: add((night) => night.fees.amount),
      result: add((night) => night.result!), nights: counted.length, incomplete: counted.filter((night) => night.missing.length).length,
      withoutBar: counted.filter((night) => !night.bar).length,
    },
  };
}
export type MonthResult = ReturnType<typeof resultsOfMonth>;

/**
 * Every night from a date up to yesterday, oldest first, with each act by itself, for the dashboard. Bar sales and the
 * result are left out unless asked for, because a phone must not get them.
 */
export function nightsSince(state: Workspace, from: string, today: string, withBar: boolean) {
  const days = [...new Set((state.bookings ?? []).filter((booking) => booking.date >= from && booking.date < today && active(booking))
    .map((booking) => booking.date))].sort();
  return days.map((day) => {
    const bookings = actsOn(state, day);
    const night = nightResult(state, day, bookings, today);
    return {
      date: day, tickets: night.tickets.amount, fees: night.fees.amount, missing: night.missing.length,
      ...(withBar && { bar: night.bar?.amount ?? null, result: night.result! }),
      acts: bookings.map((booking) => {
        const { tickets, fees, missing } = nightResult(state, day, [booking], today);
        return {
          id: booking.id, act: booking.act, genre: booking.performance?.genre?.trim() ?? "", tickets: tickets.amount, fees: fees.amount,
          /** Left out when nobody has entered it, and for free entry, where no tickets are sold. */
          ...(tickets.entered && !tickets.freeEntry && { sold: tickets.sold }), missing: missing.length,
        };
      }),
    };
  });
}
export type DashboardNight = ReturnType<typeof nightsSince>[number];

export const barSalesInput = z.object({
  date,
  /** In øre, without VAT. Null removes the amount, which is not the same as 0. */
  amount: z.number().int().min(0).max(100_000_000).nullable(),
  by: z.string().trim().min(2, "Enter your name.").max(300),
  /** When the amount on screen was saved, or null when there was none. */
  seen: z.string().max(40).nullable(),
});

export class BarSalesError extends Error {
  readonly current?: BarSales;
  constructor(message: string, current?: BarSales) {
    super(message);
    this.current = current;
  }
}

/** Every way an amount comes in goes through here, whether someone types it or a till sends it. */
export function saveBarSales(state: Workspace, input: z.infer<typeof barSalesInput>, source: BarSource, today: string, now = new Date()) {
  const { date: day, amount, by, seen } = input;
  if (day > today) throw new BarSalesError("Bar sales can be entered from the day of the show.");
  if (!actsOn(state, day).length) throw new BarSalesError("There is no confirmed show on this date.");
  const current = state.barSales?.[day];
  // Someone else saved in the meantime, or a till would replace an amount that a person entered.
  if ((current?.at ?? null) !== seen)
    throw new BarSalesError("Bar sales for this night were changed after you opened it.", current);
  if (current?.source === "manual" && source !== "manual")
    throw new BarSalesError("Someone entered this amount by hand. Ask before replacing it.", current);
  const entries = { ...state.barSales };
  if (amount === null) delete entries[day];
  else entries[day] = { amount, source, by, at: now.toISOString() };
  state.barSales = entries;
}
