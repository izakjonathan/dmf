import assert from "node:assert/strict";
import test from "node:test";
import type { Booking } from "../lib/bookings.ts";
import { clipGenderTotals, copenhagenWorkbookData, saveCopenhagenCase, saveCopenhagenConcert, settlementView } from "../lib/copenhagen-settlement.ts";
import { programmeHtml, programmeRows } from "../lib/concert-programme.ts";
import { empty, type Musician, type Payment } from "../lib/model.ts";

const details = {
  year: "2026", caseNumber: "KK-1", venueName: "Fictional Venue", projectLead: "Lead",
  grantPaidMinor: null, overpaymentMinor: null, genderClips: { men: null, women: null, nonBinary: null },
  declarations: { selfPaid: null, tariff: null, chargedAdmission: null },
};
const review = { extraordinary: false, confirmed: true as const, ticketPriceMinor: 10000, entranceIncomeMinor: 50000, paidHonorariaMinor: 945000 };

function concert(state: ReturnType<typeof empty>, date: string, act: string, genders: string[]) {
  const id = crypto.randomUUID();
  const members = genders.map((gender, index) => {
    const musicianId = crypto.randomUUID();
    state.musicians.push({ id: musicianId, name: act + " " + index, gender: gender || undefined } as unknown as Musician);
    const paymentId = crypto.randomUUID();
    const member = { id: crypto.randomUUID(), musicianId, paymentId, name: act + " " + index, email: "m@example.test", attendance: "played" as const };
    state.payments.push({ id: paymentId, memberId: member.id, musicianId, bookingId: id, name: member.name, band: act, venue: "V",
      kind: "Payment", amount: 315000, paidOn: date, performedOn: date, recordedAt: date, reference: "", notes: "" } as Payment);
    return member;
  });
  const booking: Booking = {
    id, date, act, dueOn: date, contactEmail: "c@example.test", expectedMembers: members.length, fee: 315000,
    paymentType: "Bank transfer", version: 1, sourceVersion: 1, confirmedAt: date + "T22:00:00Z",
    slot: { start: "20:00", end: "23:00" }, operations: { ticketPrice: 100, ticketsSold: 5, entranceIncome: 500 }, members,
  };
  (state.bookings ??= []).push(booking);
  return booking;
}

test("clip gender totals come from the musicians' own answers", () => {
  const performers = [
    { memberId: "a", name: "A", gender: "Woman" }, { memberId: "b", name: "B", gender: "Man" },
    { memberId: "c", name: "C", gender: "Non-binary" }, { memberId: "d", name: "D", gender: "Prefer not to say" },
  ];
  assert.deepEqual(clipGenderTotals([{ usedClips: 4, performers }]), { men: 1, women: 1, nonBinary: 1, notStated: 1, unassigned: 0 });
  assert.deepEqual(clipGenderTotals([{ usedClips: 2, performers }]), { men: 0, women: 0, nonBinary: 0, notStated: 0, unassigned: 2 });
  assert.deepEqual(clipGenderTotals([{ usedClips: 2, clipMemberIds: ["a", "c"], performers }]), { men: 0, women: 1, nonBinary: 1, notStated: 0, unassigned: 0 });
});

test("a concert review records who got the clips, and the final settlement uses their genders", () => {
  const state = empty();
  const full = concert(state, "2026-03-02", "Full Clips", ["Woman", "Man", ""]);
  const partial = concert(state, "2026-09-10", "Two Clips", ["Woman", "Non-binary", "Man"]);
  const id = saveCopenhagenCase(state, details);
  const grant = state.copenhagenCases![0];
  saveCopenhagenConcert(state, grant, full.id, { ...review, usedClips: 3 });
  const [a, b, c] = partial.members.map(m => m.id);
  assert.throws(() => saveCopenhagenConcert(state, grant, partial.id, { ...review, usedClips: 2, clipMemberIds: [a] }), /Choose 2 musicians/);
  assert.throws(() => saveCopenhagenConcert(state, grant, partial.id, { ...review, usedClips: 2, clipMemberIds: [a, "x"] }), /performed/);
  saveCopenhagenConcert(state, grant, partial.id, { ...review, usedClips: 2, clipMemberIds: [a, b] });
  assert.ok(c);
  assert.deepEqual(settlementView(state, "2026", id).genderTotals, { men: 1, women: 2, nonBinary: 1, notStated: 1, unassigned: 0 });
  assert.deepEqual(copenhagenWorkbookData(state, grant, "annual").grant.genderClips, { men: 1, women: 2, nonBinary: 1 });
  grant.genderClips.men = 0;
  assert.deepEqual(copenhagenWorkbookData(state, grant, "annual").grant.genderClips, { men: 0, women: 2, nonBinary: 1 });
  // Changing a musician's gender doesn't make the amounts review stale.
  (state.musicians.find(m => m.id === full.members[2].musicianId) as Musician).gender = "Man";
  assert.equal(settlementView(state, "2026", id).concerts.every(row => !row.stale), true);
});

test("the concert programme lists concerts held in the period", () => {
  const state = empty();
  const march = concert(state, "2026-03-02", "March <Band>", ["Woman"]);
  concert(state, "2026-09-10", "September Band", ["Man", "Man"]);
  concert(state, "2026-04-01", "Cancelled", ["Man"]).cancelled = true;
  saveCopenhagenCase(state, details);
  const grant = state.copenhagenCases![0];
  saveCopenhagenConcert(state, grant, march.id, { ...review, usedClips: 1 });
  const half = programmeRows(state, "2026", "first-half", grant);
  assert.deepEqual(half, [{ date: "2026-03-02", time: "20:00–23:00", act: "March <Band>", musicians: 1, ticketPrice: "100 kr.", clips: 1 }]);
  assert.equal(programmeRows(state, "2026", "annual").length, 2);
  const html = programmeHtml({ venue: "Venue", address: "Street 1", year: "2026", period: "first-half", caseNumber: "KK-1", rows: half });
  assert.match(html, /Koncertprogram 1\. halvår 2026/);
  assert.match(html, /March &lt;Band&gt;/);
  assert.match(html, /mandag 02\.03\.2026/);
});

test("concert review flags musicians paid below the DMF minimum tariff, without making the review stale", () => {
  const state = empty();
  const spring = concert(state, "2026-03-02", "Before Tariff", ["Woman"]);
  const autumn = concert(state, "2026-09-10", "Autumn", ["Woman", "Man"]);
  const low = state.payments.find(p => p.memberId === autumn.members[1].id)!;
  low.amount = 200000;
  const id = saveCopenhagenCase(state, details);
  saveCopenhagenConcert(state, state.copenhagenCases![0], autumn.id, { ...review, usedClips: 2 });
  const rows = new Map(settlementView(state, "2026", id).concerts.map(row => [row.id, row]));
  assert.deepEqual(rows.get(spring.id)!.belowTariff, []);
  assert.deepEqual(rows.get(autumn.id)!.belowTariff, ["Autumn 1"]);
  assert.equal(rows.get(autumn.id)!.stale, false);
});
