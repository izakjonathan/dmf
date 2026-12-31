import assert from "node:assert/strict";
import test from "node:test";
import type { Booking, BookingMember } from "../lib/bookings.ts";
import { fullTour, guides } from "../lib/guides.ts";
import { addDays, bestActs, byGenre, byMonth, byWeekday, change, findings, genreName, monthsBack, split, totals, weeksAhead } from "../lib/insights.ts";
import { empty } from "../lib/model.ts";
import { nightsSince, resultOfNight, saveBarSales } from "../lib/night-result.ts";

const today = "2026-11-20"; // a Friday
const member = () => ({ id: crypto.randomUUID(), musicianId: crypto.randomUUID(), name: "Fictional", email: "a@example.test", attendance: "played" }) as BookingMember;
const show = (act: string, date: string, sold: number | undefined, genre = "", extra: Partial<Booking> = {}): Booking => ({
  id: crypto.randomUUID(), act, date, dueOn: date, contactEmail: "band@example.test", expectedMembers: 2, fee: 100000, paymentType: "Bank transfer",
  version: 1, confirmedAt: date + "T23:00:00Z", members: [member(), member()], operations: { ticketPrice: 100, ...(sold !== undefined && { ticketsSold: sold }) },
  ...(genre && { performance: { genre } as Booking["performance"] }), ...extra,
});
const venue = (...bookings: Booking[]) => ({ ...empty(), bookings });
const nights = (...bookings: Booking[]) => nightsSince(venue(...bookings), "2024-01-01", today, true);

test("a night has the same numbers here as in the result of that night, and a phone gets no bar sales", () => {
  const state = venue(show("One", "2026-11-14", 50), show("Two", "2026-11-14", 30), show("Tonight", today, 10), show("Pencil", "2026-11-13", 9, "", { tentative: true }));
  saveBarSales(state, { date: "2026-11-14", amount: 700000, by: "Test Manager", seen: null }, "manual", today);
  const [night, ...others] = nightsSince(state, "2026-01-01", today, true);
  const same = resultOfNight(state, "2026-11-14", today)!;
  assert.equal(others.length, 0);
  assert.deepEqual([night.tickets, night.fees, night.bar, night.result], [same.tickets.amount, same.fees.amount, 700000, same.result]);
  assert.equal(night.acts.reduce((sum, act) => sum + act.tickets - act.fees, 0), night.tickets - night.fees);
  assert.doesNotMatch(JSON.stringify(nightsSince(state, "2026-01-01", today, false)), /"bar"|"result"|700000/);
});

test("a number nobody entered is left out of the average, not counted as 0", () => {
  const all = nights(show("A", "2026-11-06", 100), show("B", "2026-11-07", undefined), show("C", "2026-11-13", 0), show("Free", "2026-11-14", undefined, "", { operations: { ticketPrice: 0 } }));
  assert.equal(totals(all).soldPerShow, 50);
  assert.equal(totals(all).withoutBar, 4);
  assert.equal(totals(all).missing, 1);
});

test("a period is whole months, compared with the same stretch before it", () => {
  const days = ["2026-06-01", "2026-05-31", "2026-05-20", "2025-12-01", "2025-11-30"];
  const { start, now, before } = split(nights(...days.map((day) => show("A", day, 1))), 6, today);
  assert.equal(start, "2026-06-01");
  assert.deepEqual(now.map((night) => night.date), ["2026-06-01"]);
  assert.deepEqual(before.map((night) => night.date), ["2025-12-01"]);
  assert.deepEqual(byMonth(now, start, 6).map((month) => month.month), ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
  assert.equal(monthsBack("2026-03-31", 1), "2026-02-28");
  assert.equal(change(110, 100, 2), undefined);
  assert.equal(change(110, 100, 3), 10);
});

test("genres written differently count together", () => {
  assert.equal(genreName(" jazz, soul"), "Jazz");
  assert.equal(genreName("Rock & roll"), "Rock & roll");
  const groups = byGenre(nights(show("A", "2026-11-06", 80, "Jazz"), show("B", "2026-11-07", 40, "jazz / funk"), show("C", "2026-11-13", 10)));
  assert.deepEqual(groups, [{ name: "Jazz", shows: 2, sold: 60, soldShows: 2, left: 280000 }]);
});

test("acts are listed by how well they sell, and open their latest booking", () => {
  const last = show("Copper Street", "2026-11-13", 90);
  const [first, second] = bestActs(nights(show("copper street", "2026-10-02", 70), last, show("Low Tide", "2026-11-06", 60)));
  assert.deepEqual([first.name, first.shows, first.sold, first.id], ["Copper Street", 2, 80, last.id]);
  assert.equal(second.name, "Low Tide");
});

test("a usual show night without a booking is open, and what stands out needs enough shows behind it", () => {
  const played = [6, 13, 20, 27].flatMap((back) => [show("Thu", addDays(today, -back - 2), 40), show("Sat", addDays(today, -back), 90)]);
  const all = nights(...played);
  assert.equal(byWeekday(all)[3].nights, 4);
  const saturday = addDays(today, 1 + 7);
  const weeks = weeksAhead([{ id: "x", date: saturday, act: "Booked" }, { id: "y", date: addDays(saturday, 7), act: "Maybe", tentative: true }], all, today);
  const state = (date: string) => weeks.flat().find((day) => day.date === date)?.state;
  assert.equal(weeks.flat().length, 56);
  assert.deepEqual([state(addDays(today, -1)), state(today), state(saturday), state(addDays(saturday, 7)), state(addDays(saturday, 14))], ["past", "free", "booked", "pencil", "open"]);
  const found = findings(all, weeks);
  assert.ok(found.some((item) => item.id === "open") && found.some((item) => item.id === "pencil"));
  assert.match(found.find((item) => item.id === "weekday")!.title, /sell best, \d+ tickets a night$/);
  assert.equal(findings(all.slice(0, 2), weeks).some((item) => item.id === "weekday"), false);
});

test("every guide is short, and a phone's guides never mention bar sales", () => {
  for (const wide of [true, false]) for (const guide of guides(wide)) assert.ok(guide.steps.length >= 2 && guide.steps.length <= 7, guide.id);
  assert.doesNotMatch(JSON.stringify(guides(false)), /bar sales/i);
});

test("the full tour holds every step of every guide, in order", () => {
  for (const wide of [true, false]) assert.deepEqual(fullTour(wide).steps.map((step) => step.title), guides(wide).flatMap((guide) => guide.steps.map((step) => step.title)));
});
