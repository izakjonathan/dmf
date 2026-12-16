import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { venueConditionsVersion } from "../lib/contract-conditions.ts";
import { contractFile, hasContractPdf } from "../lib/contract-document.ts";
import { contractPdf, type ContractPdfInput } from "../lib/contract-pdf.ts";

const input: ContractPdfInput = {
  id: "2f6c1b90-5d1e-4b7a-9c3f-0a8e7d41c255",
  offer: {
    organizer: { name: "Test Venue", legalName: "Test Venue ApS", address: "Testvej 1, 2200 København N", cvr: "12345678", email: "venue@example.dk", phone: "" },
    performanceDate: "2027-02-06", start: "21:00", end: "23:30", sets: 2, minutesPerSet: 60, bookingAct: "Test Kvartet",
    fee: 320000, payOn: "2027-02-08", returnBy: "2027-01-30", specialTerms: "", organizerSigner: "",
  },
  performer: { name: "Test Person", email: "test@example.dk", address: "Testvej 2, 2200 København N", phone: "", band: "", cvr: "", payee: "Individual" },
};
const pages = async (value: ContractPdfInput) => {
  const doc = await PDFDocument.load(await contractPdf(value));
  return { count: doc.getPageCount(), title: doc.getTitle() };
};

test("a normal contract is two pages and is named after the act and date", async () => {
  assert.deepEqual(await pages(input), { count: 2, title: "Performance contract: Test Kvartet, 2027-02-06" });
});
test("the longest allowed agreements and unusual characters still print", async () => {
  const { count } = await pages({ ...input,
    offer: { ...input.offer, bookingAct: "W".repeat(300), specialTerms: "word ".repeat(400), requests: "x\n".repeat(1000) },
    performer: { ...input.performer, name: "李 Łukasz 🎸 ​" } });
  assert.ok(count > 2);
});

test("only contracts on the venue's own terms are sent as a PDF, and the file name is safe", async () => {
  assert.equal(hasContractPdf({ conditionsVersion: venueConditionsVersion }), true);
  assert.equal(hasContractPdf({ conditionsVersion: "dmf-red-2019-en-1" }), false);
  const { filename } = await contractFile({ ...input, offer: { ...input.offer, bookingAct: 'Søren "Ærø" / Band\r\n' } });
  assert.equal(filename, "Contract-Soren-aero-Band-2027-02-06.pdf");
});
