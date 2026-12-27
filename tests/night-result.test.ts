import assert from "node:assert/strict";
import test from "node:test";
import type { Booking, BookingMember } from "../lib/bookings.ts";
import { accountantLedgerCsv } from "../lib/accountant-ledger.ts";
import { programmeRows } from "../lib/concert-programme.ts";
import { copenhagenWorkbookData, saveCopenhagenCase, saveCopenhagenConcert, settlementView } from "../lib/copenhagen-settlement.ts";
import { filingSelection, paymentReportingView, saveTaxReview } from "../lib/payment-reporting.ts";
import { buildHonorariumReport, honorariumReviewCsv } from "../lib/tax-report.ts";
import { clientWorkspace, empty, type Payment } from "../lib/model.ts";
import { BarSalesError, resultOfNight, resultsOfMonth, saveBarSales } from "../lib/night-result.ts";

const day = "2026-11-14", today = "2026-11-20";
const played = (attendance?: BookingMember["attendance"]) =>
  ({ id: crypto.randomUUID(), musicianId: crypto.randomUUID(), name: "Fictional", email: "a@example.test", attendance }) as BookingMember;
const show = (act: string, extra: Partial<Booking> = {}): Booking => ({
  id: crypto.randomUUID(), act, date: day, dueOn: day, contactEmail: "band@example.test", expectedMembers: 2, fee: 100000,
  paymentType: "Bank transfer", version: 1, confirmedAt: day + "T23:00:00Z", members: [played("played"), played("played")],
  operations: { ticketPrice: 100, ticketsSold: 50 }, ...extra,
});
const venue = (...bookings: Booking[]) => ({ ...empty(), bookings });
const enter = (state: ReturnType<typeof venue>, amount: number | null, seen: string | null = null, date = day) =>
  saveBarSales(state, { date, amount, by: "Test Manager", seen }, "manual", today);

test("tickets are counted without VAT and fees are taken off", () => {
  const night = resultOfNight(venue(show("One")), day, today)!;
  assert.deepEqual(night.tickets, { amount: 400000, sold: 50, freeEntry: false, entered: true });
  assert.deepEqual(night.fees, { amount: 200000, expected: false });
  assert.equal(night.result, 200000);
  assert.deepEqual(night.missing, []);
  // 55,55 kr. × 3 = 166,65 kr., of which 133,32 kr. is income.
  assert.equal(resultOfNight(venue(show("Odd", { operations: { ticketPrice: "55,55", ticketsSold: 3 } })), day, today)!.tickets.amount, 13332);
});

test("all acts on one date count together, also one that ends after midnight", () => {
  const night = resultOfNight(venue(show("Early"), show("Late", { slot: { start: "23:30", end: "01:15" } }),
    show("Other night", { date: "2026-11-15" })), day, today)!;
  assert.deepEqual(night.acts, ["Early", "Late"]);
  assert.equal(night.tickets.amount, 800000);
  assert.equal(night.fees.amount, 400000);
});

test("an empty bar is not zero", () => {
  const state = venue(show("One"));
  assert.equal(resultOfNight(state, day, today)!.bar, undefined);
  enter(state, 0);
  assert.equal(resultOfNight(state, day, today)!.bar!.amount, 0);
  enter(state, 1234567, state.barSales![day].at);
  const night = resultOfNight(state, day, today)!;
  assert.equal(night.result, 200000 + 1234567);
  assert.equal(night.bar!.by, "Test Manager");
  assert.equal(night.bar!.source, "manual");
  enter(state, null, night.bar!.at);
  assert.equal(resultOfNight(state, day, today)!.bar, undefined);
});

test("missing tickets are named, and free entry is not missing", () => {
  const night = resultOfNight(venue(show("Counted"), show("Forgotten", { operations: { ticketPrice: 80 } }),
    show("Free", { operations: { ticketPrice: 0 } }), show("Old", { operations: undefined })), day, today)!;
  assert.deepEqual(night.missing, ["Tickets sold for Forgotten", "Ticket price for Old"]);
  assert.equal(night.tickets.amount, 400000);
  assert.equal(night.tickets.freeEntry, false);
  const free = resultOfNight(venue(show("Free", { operations: { ticketPrice: 0 } })), day, today)!;
  assert.equal(free.tickets.freeEntry, true);
  assert.deepEqual(free.missing, []);
  assert.equal(resultOfNight(venue(show("Forgotten", { operations: { ticketPrice: 80 } })), day, today)!.tickets.entered, false);
  // Tickets counted as 0 sold are an answer too.
  assert.deepEqual(resultOfNight(venue(show("Nobody", { operations: { ticketPrice: 80, ticketsSold: 0 } })), day, today)!.missing, []);
});

test("fees are expected until attendance is confirmed, and then only for those who played", () => {
  const before = resultOfNight(venue(show("One", { confirmedAt: undefined, expectedMembers: 3, members: [played()] })), day, today)!;
  assert.deepEqual(before.fees, { amount: 300000, expected: true });
  assert.deepEqual(before.missing, ["Who played with One"]);
  const absent = resultOfNight(venue(show("One", { members: [played("played"), played("absent")] })), day, today)!;
  assert.deepEqual(absent.fees, { amount: 100000, expected: false });
  const open = resultOfNight(venue(show("One", { members: [played("played"), played("issue")] })), day, today)!;
  assert.equal(open.missing.length, 1);
});

test("a recorded payment counts as it was paid, after refunds and without voided ones", () => {
  const member = played("played"), state = venue(show("One", { members: [member] }));
  const payment = (id: string, extra: Partial<Payment>) => ({ id, musicianId: member.musicianId, kind: "Payment", amount: 90000, ...extra }) as Payment;
  member.paymentId = "paid";
  state.payments = [payment("paid", {}), payment("back", { kind: "Refund", amount: 15000, originalPaymentId: "paid" })];
  assert.equal(resultOfNight(state, day, today)!.fees.amount, 75000);
  state.payments[0].voidReason = "Entered twice";
  assert.equal(resultOfNight(state, day, today)!.fees.amount, 100000);
});

test("cancelled and unconfirmed bookings stay out", () => {
  const off = [show("Cancelled", { cancelled: true }), show("Pencilled", { tentative: true })];
  assert.equal(resultOfNight(venue(...off), day, today), undefined);
  assert.deepEqual(resultOfNight(venue(show("One"), ...off), day, today)!.acts, ["One"]);
  assert.throws(() => enter(venue(...off), 100), BarSalesError);
});

test("a night that has not been yet has expected fees and no result", () => {
  const state = venue(show("Soon", { date: "2026-11-28", confirmedAt: undefined, members: [] }));
  const night = resultOfNight(state, "2026-11-28", today)!;
  assert.equal(night.upcoming, true);
  assert.equal(night.result, undefined);
  assert.equal(night.fees.amount, 200000);
  assert.throws(() => enter(state, 100, null, "2026-11-28"), /from the day of the show/);
});

test("a month lists the nights that have been, newest first, and counts the ones not complete", () => {
  const state = venue(show("First", { date: "2026-11-02" }), show("Second", { operations: { ticketPrice: 80 } }),
    show("Coming", { date: "2026-11-28" }), show("October", { date: "2026-10-31" }));
  enter(state, 50000, null, "2026-11-02");
  const { nights, total } = resultsOfMonth(state, "2026-11", today);
  assert.deepEqual(nights.map((night) => night.date), ["2026-11-14", "2026-11-02"]);
  assert.deepEqual(total, { tickets: 400000, bar: 50000, fees: 400000, result: 50000, nights: 2, incomplete: 1, withoutBar: 1 });
  assert.deepEqual(resultsOfMonth(state, "2026-09", today).nights, []);
});

test("a month leaves tonight out until who played is recorded", () => {
  const tonight = show("Tonight", { date: today, confirmedAt: undefined }), state = venue(show("First"), tonight);
  const before = resultsOfMonth(state, "2026-11", today);
  assert.deepEqual(before.nights.map((night) => night.waiting), [true, false]);
  assert.equal(before.total.fees, 200000);
  assert.equal(before.total.nights, 1);
  assert.equal(resultsOfMonth(state, "2026-11", "2026-11-21").total.fees, 400000, "a night that is over always counts");
  tonight.confirmedAt = today + "T23:00:00Z";
  assert.equal(resultsOfMonth(state, "2026-11", today).total.fees, 400000);
});

test("two people cannot replace each other's amount, and a till never replaces one entered by hand", () => {
  const state = venue(show("One"));
  enter(state, 100);
  assert.throws(() => enter(state, 200), (error: BarSalesError) => error.current?.amount === 100);
  const { at } = state.barSales![day];
  assert.throws(() => saveBarSales(state, { date: day, amount: 300, by: "Till", seen: at }, "ajour", today), /by hand/);
  assert.equal(state.barSales![day].amount, 100);
});

test("bar sales reach neither the workspace on the phone nor any report", () => {
  const member = played("played"), booking = show("One", { members: [member], operations: { ticketPrice: 100, ticketsSold: 50, entranceIncome: 5000 } });
  const state = venue(booking);
  member.paymentId = crypto.randomUUID();
  state.musicians = [{ id: member.musicianId, name: "Fictional", email: "a@example.test", residence: "Denmark", payee: "Individual" } as (typeof state.musicians)[number]];
  state.payments = [{ id: member.paymentId, memberId: member.id, musicianId: member.musicianId, bookingId: booking.id, name: "Fictional", band: "One",
    venue: "Fictional Venue", kind: "Payment", amount: 100000, paidOn: "2026-11-16", performedOn: day, recordedAt: "2026-11-16T10:00:00Z", reference: "", notes: "", voucher: "SB-2026-0001" } as Payment];
  const grantId = saveCopenhagenCase(state, { year: "2026", caseNumber: "DEMO", venueName: "Fictional Venue", projectLead: "Fictional Lead", grantPaidMinor: 1000,
    overpaymentMinor: null, genderClips: { men: 1, women: 0, nonBinary: 0 }, declarations: { selfPaid: "Ja", tariff: null, chargedAdmission: "Ja" } });
  const grant = state.copenhagenCases![0];
  saveCopenhagenConcert(state, grant, booking.id, { usedClips: 1, extraordinary: false, confirmed: true, concertVenue: "Fictional Hall",
    ticketPriceMinor: 10000, entranceIncomeMinor: 500000, paidHonorariaMinor: 100000 });
  saveTaxReview(state, member.paymentId, { treatment: "b-income", confirmed: true, payer: "12345678", periodStart: day, periodEnd: day }, today, today + "T10:00:00Z");
  const reports = () => [
    accountantLedgerCsv(state, { year: "2026" }), copenhagenWorkbookData(state, grant, "annual"), settlementView(state, "2026", grantId),
    programmeRows(state, "2026", "annual", grant), paymentReportingView(state), filingSelection(state, [member.paymentId!], today),
    honorariumReviewCsv(buildHonorariumReport(state.payments as never, { year: "2026" } as never)), clientWorkspace(state),
  ];
  const before = structuredClone(reports());
  assert.match(String(before[0]), /SB-2026-0001/);
  enter(state, 98765432);
  const after = structuredClone(reports());
  assert.deepEqual(after, before);
  assert.doesNotMatch(JSON.stringify(after), /barSales|98765432|Test Manager/);
});
