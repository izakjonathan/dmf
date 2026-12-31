import test from "node:test";
import assert from "node:assert/strict";
import { validCprFormat } from "../lib/basics.ts";
import { demoWorkspace, musicianSchema, paymentRecord, venueSchema } from "../lib/model.ts";
import { eindkomstDeadline, reportingMonths, suggestedTreatment } from "../lib/reporting-deadlines.ts";
import { paymentReportingView } from "../lib/payment-reporting.ts";

test("eIndkomst deadlines: the 10th, the 17th for December, moved off weekends", () => {
  assert.equal(eindkomstDeadline("2026-11"), "2026-12-10"); // Thursday
  assert.equal(eindkomstDeadline("2026-12"), "2027-01-18"); // 17 Jan 2027 is a Sunday
  assert.equal(eindkomstDeadline("2026-09"), "2026-10-12"); // 10 Oct 2026 is a Saturday
  assert.equal(eindkomstDeadline("2027-01"), "2027-02-10");
});

test("tax treatment follows who is paid and where they live", () => {
  assert.equal(suggestedTreatment({ payee: "Individual" }).treatment, "b-income");
  assert.equal(suggestedTreatment({ payee: "Individual", residence: "Abroad" }).treatment, "manual");
  assert.equal(suggestedTreatment({ payee: "Business", businessType: "Sole trader" }).treatment, "manual");
  assert.equal(suggestedTreatment({ payee: "Business", businessType: "Sole trader", vatRegistered: "No" }).treatment, "b-income");
  assert.equal(suggestedTreatment({ payee: "Business", businessType: "Sole trader", vatRegistered: "Yes" }).treatment, "invoice");
  assert.equal(suggestedTreatment({ payee: "Business", businessType: "Company" }).treatment, "invoice");
  assert.equal(suggestedTreatment(undefined).treatment, "manual");
});

test("musician details validate CPR, business type and country", () => {
  const base = {
    name: "Test Player", email: "player@example.test", phone: "", address: "Example Street 1",
    band: "", cvr: "", cpr: "", payee: "Individual", preferredPaymentType: "Bank transfer",
    registration: "1234", account: "1234567",
  };
  assert.equal(musicianSchema.safeParse(base).success, true);
  assert.equal(musicianSchema.safeParse({ ...base, preferredPaymentType: "Cash" }).success, false);
  assert.equal(musicianSchema.safeParse({ ...base, cpr: "321390-1234" }).success, false);
  assert.equal(musicianSchema.safeParse({ ...base, cpr: "010190-1234", gender: "" }).success, true);
  assert.equal(musicianSchema.safeParse({ ...base, gender: "Unknown" }).success, false);
  assert.equal(musicianSchema.safeParse({ ...base, payee: "Business", cvr: "12345678" }).success, false);
  assert.equal(musicianSchema.safeParse({ ...base, payee: "Business", cvr: "12345678", businessType: "Company" }).success, true);
  assert.equal(musicianSchema.safeParse({ ...base, residence: "Abroad" }).success, false);
  assert.equal(musicianSchema.safeParse({ ...base, residence: "Abroad", country: "Sweden" }).success, true);
  assert.equal(validCprFormat("0101901234"), true);
  assert.equal(validCprFormat("01019012345"), false);
});

test("a payment to a Danish-resident individual needs a CPR on file", () => {
  const state = demoWorkspace();
  const person = state.musicians[0];
  const payment = {
    id: crypto.randomUUID(), musicianId: person.id, paidOn: "2026-11-20", performedOn: "2026-11-19",
    band: person.band, reference: "", amount: 100000, kind: "Payment", notes: "",
  };
  person.cprOnFile = false;
  assert.throws(() => paymentRecord(state, payment), /CPR number/);
  person.residence = "Abroad";
  person.country = "Sweden";
  assert.doesNotThrow(() => paymentRecord(state, payment));
  person.residence = undefined;
  person.cprOnFile = true;
  assert.doesNotThrow(() => paymentRecord(state, payment));
});

test("open SKAT work is grouped by payment month with the deadline", () => {
  const state = demoWorkspace();
  state.musicians[2].payee = "Business";
  state.musicians[2].businessType = "Company";
  state.musicians[3].residence = "Abroad";
  state.musicians[1].cprOnFile = false;
  const [november] = reportingMonths(state);
  assert.deepEqual(november, {
    month: "2026-11", deadline: "2026-12-10", open: 3, bIncome: 2, accountant: 1, missingCpr: 1,
  });
  const id = state.payments[0].id;
  state.paymentReporting = {
    reviews: { [id]: { treatment: "b-income", payer: "12345678", periodStart: "2026-11-05", periodEnd: "2026-11-05", reviewedAt: "2026-11-07" } },
    batches: [{ id: "b", batch: "1", checksum: "", paymentIds: [id], month: "2026-11", venue: "v", payer: "12345678", reporter: "12345678",
      createdAt: "2026-11-08", receipt: { result: "accepted", reference: "R1", date: "2026-11-09", recordedAt: "2026-11-09" } }],
  };
  assert.equal(reportingMonths(state)[0].open, 2);
  const view = paymentReportingView(state);
  assert.equal(view.payer, state.venue.cvr);
  assert.equal(view.suggestions[state.payments[2].id].treatment, "invoice");
  assert.equal(view.suggestions[id], undefined);
  state.venue.seNumber = "87654321";
  assert.equal(paymentReportingView(state).payer, "87654321");
  assert.equal(venueSchema.shape.seNumber.safeParse("123").success, false);
});
