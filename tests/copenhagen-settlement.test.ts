import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import type { Booking } from "../lib/bookings.ts";
import { copenhagenWorkbookData, saveCopenhagenCase, saveCopenhagenConcert, settlementView } from "../lib/copenhagen-settlement.ts";
import { makeCopenhagenWorkbook } from "../lib/copenhagen-xlsx.ts";
import { clientWorkspace, empty, linkRefundToPayment, paymentRecord, type Payment } from "../lib/model.ts";

const details = {
  year: "2026", caseNumber: "DEMO-CASE", venueName: "Fictional Venue", projectLead: "Fictional Lead",
  grantPaidMinor: 123456, overpaymentMinor: null, genderClips: { men: 1, women: 0, nonBinary: 0.5 },
  declarations: { selfPaid: "Ja", tariff: null, chargedAdmission: "Ja" } as const,
};

const reviewed = {
  usedClips: 1, extraordinary: false, confirmed: true, concertVenue: "Fictional Hall",
  ticketPriceMinor: 5055, entranceIncomeMinor: 30001, paidHonorariaMinor: 100001,
} as const;

function fixture() {
  const state = empty();
  const booking = (date: string, act: string) => {
    const id = crypto.randomUUID();
    const [memberId, musicianId, paymentId] = Array.from({ length: 3 }, () => crypto.randomUUID());
    const concert: Booking = {
      id, date, act, dueOn: date, contactEmail: "artist@example.test", expectedMembers: 2, fee: 100001,
      paymentType: "Bank transfer", version: 1, sourceVersion: 1, confirmedAt: date + "T22:00:00Z",
      operations: { ticketPrice: "50,55", entranceIncome: "300.01" },
      members: [
        { id: memberId, musicianId, paymentId, name: "Fictional Artist", email: "artist@example.test", attendance: "played" },
        { id: crypto.randomUUID(), musicianId: crypto.randomUUID(), name: "Fictional Absence", email: "absent@example.test", attendance: "absent" },
      ],
    };
    (state.bookings ??= []).push(concert);
    const payment: Payment = {
      id: paymentId, memberId, musicianId, bookingId: id, name: "Fictional Artist", band: act, venue: "Fictional Venue",
      kind: "Payment", amount: 100001, paidOn: "2026-07-12", performedOn: date, recordedAt: "2026-07-12T10:00:00Z",
      reference: "", notes: "",
    };
    state.payments.push(payment);
    return concert;
  };
  return { state, booking };
}

test("Copenhagen review uses confirmed performances, exact linked payments and the correct reporting period", () => {
  const { state, booking } = fixture();
  const june = booking("2026-06-30", "Fictional June Artist");
  const july = booking("2026-07-01", "Fictional July Artist");
  const extra = booking("2026-06-25", "Fictional Extraordinary Concert");
  booking("2026-06-20", "[TEST] Fixture");
  booking("2026-06-21", "Cancelled Fixture").cancelled = true;
  const id = saveCopenhagenCase(state, details);
  const grant = state.copenhagenCases![0];
  const view = settlementView(state, "2026", id);
  const row = view.concerts.find(item => item.id === june.id);
  assert.equal(view.concerts.length, 3);
  assert.equal(row?.musicians, 1);
  assert.equal(row?.paidHonorariaMinor, 100001);
  assert.equal(row?.ticketPriceMinor, 5055);
  assert.equal(row?.entranceIncomeMinor, 30001);
  assert.equal(Object.hasOwn(clientWorkspace(state), "copenhagenCases"), false);
  assert.throws(() => saveCopenhagenConcert(state, grant, june.id, { ...reviewed, usedClips: 2 }), /at most one/);
  saveCopenhagenConcert(state, grant, june.id, reviewed);
  saveCopenhagenConcert(state, grant, july.id, reviewed);
  saveCopenhagenConcert(state, grant, extra.id, { ...reviewed, usedClips: 0, extraordinary: true });
  assert.deepEqual(copenhagenWorkbookData(state, grant, "first-half").concerts.map(item => item.act), [extra.act, june.act]);
  assert.deepEqual(copenhagenWorkbookData(state, grant, "annual").concerts.map(item => item.act), [june.act, july.act]);
  assert.throws(() => saveCopenhagenCase(state, details), /already registered/);
  saveCopenhagenCase(state, { ...details, caseNumber: "CASE-2" });
  assert.throws(() => saveCopenhagenConcert(state, state.copenhagenCases![1], june.id, reviewed), /another Copenhagen grant/);
  june.date = "2026-07-01";
  assert.throws(() => copenhagenWorkbookData(state, grant, "first-half"), /changed/);
  state.payments.find(p => p.bookingId === july.id)!.voidReason = "Corrected";
  assert.equal(settlementView(state, "2026", grant.id).concerts.find(item => item.id === july.id)?.paidHonorariaMinor, null);
  assert.throws(() => copenhagenWorkbookData(state, grant, "annual"), /changed/);
});

test("Copenhagen workbooks expand with formulas, municipal content and literal venue text", async () => {
  const { state, booking } = fixture();
  const id = saveCopenhagenCase(state, details);
  const grant = state.copenhagenCases!.find(item => item.id === id)!;
  for (let day = 1; day <= 29; day++) {
    const concert = booking("2026-06-" + String(day).padStart(2, "0"), '=Fictional & <Program> "_x000A_"');
    saveCopenhagenConcert(state, grant, concert.id, reviewed);
  }

  for (const period of ["first-half", "annual"] as const) {
    const data = copenhagenWorkbookData(state, grant, period);
    const originalName = period === "first-half" ? "half-year" : "final-settlement";
    const original = unzipSync(await readFile("lib/report-templates/copenhagen-" + originalName + ".xlsx"));
    const output = unzipSync(await makeCopenhagenWorkbook(data));
    const sheet = strFromU8(output["xl/worksheets/sheet1.xml"]);
    const book = strFromU8(output["xl/workbook.xml"]);
    assert.match(sheet, /r="B9"[^>]*t="inlineStr"[^>]*>.*=Fictional &amp; &lt;Program&gt; "_x005F_x000A_" – Fictional Hall/);
    assert.match(sheet, /r="E37"[^>]*><v>1000\.01<\/v>/);
    assert.match(sheet, /r="H37"[^>]*><f>IFERROR\(E37\/F37,"-"\)<\/f><v>1000\.01<\/v>/);
    assert.match(sheet, period === "first-half" ? /SUM\(E9:E37\).*29000\.29/ : /SUM\(E9:E38\).*29000\.29/);
    assert.match(book, period === "first-half" ? /\$H\$40/ : /\$H\$91/);
    assert.doesNotMatch(strFromU8(output["xl/_rels/workbook.xml.rels"]), /calcChain/);
    assert.equal(output["xl/calcChain.xml"], undefined);
    for (const part of ["xl/drawings/drawing1.xml", "xl/sharedStrings.xml", "xl/printerSettings/printerSettings1.bin"])
      assert.deepEqual(output[part], original[part]);
    if (period === "annual") {
      assert.match(sheet, /r="F41"[^>]*><v>1234\.56<\/v>/);
      assert.match(sheet, /r="F48"[^>]*t="inlineStr"[^>]*><is><t xml:space="preserve">Ja<\/t>/);
      assert.match(sheet, /ref="A52:H52"/);
    }
  }
});


test("a refund changes the concert review and the verified net figures", () => {
  const { state, booking } = fixture();
  const show = booking("2026-06-30", "Fictional refunded concert");
  const original = state.payments[0];
  state.musicians = [{ id: original.musicianId, name: original.name }] as typeof state.musicians;
  saveCopenhagenCase(state, details);
  const grant = state.copenhagenCases![0];
  saveCopenhagenConcert(state, grant, show.id, reviewed);
  const input = {
    id: crypto.randomUUID(), musicianId: original.musicianId, kind: "Refund", amount: 2590,
    paidOn: "2026-07-20", performedOn: original.performedOn, band: original.band, reference: "", notes: "",
  };
  assert.throws(() => paymentRecord(state, input, true), /original payment/);
  const legacy = paymentRecord(state, input);
  state.payments.push(legacy);
  assert.throws(() => copenhagenWorkbookData(state, grant, "first-half"), /Link the refund/);
  const linked = linkRefundToPayment(state.payments, legacy, original.id);
  assert.equal(linked.bookingId, show.id);
  assert.equal(linked.memberId, original.memberId);
  state.payments[1] = linked;
  assert.equal(settlementView(state, "2026").concerts[0].stale, true);
  assert.equal(settlementView(state, "2026").concerts[0].paidHonorariaMinor, original.amount - linked.amount);
  assert.throws(() => copenhagenWorkbookData(state, grant, "first-half"), /changed/);
  state.payments.push({ ...original, id: crypto.randomUUID(), amount: 10000, bookingId: undefined, memberId: undefined });
  assert.throws(() => paymentRecord(state, {
    ...input, id: crypto.randomUUID(), originalPaymentId: original.id, amount: original.amount,
  }, true), /remaining/);
  saveCopenhagenConcert(state, grant, show.id, { ...reviewed, paidHonorariaMinor: original.amount - linked.amount });
  assert.equal(copenhagenWorkbookData(state, grant, "first-half").concerts[0].paidHonorariaMinor, original.amount - linked.amount);
});
