import assert from "node:assert/strict";
import test from "node:test";
import { accountantWorkbookCsv, honorariumClipsWorkbookCsv } from "../lib/finance-workbook-reports.ts";

test("the clips worksheet preserves an unset award, self-reported groups, and the level difference", () => {
  const csv = honorariumClipsWorkbookCsv({
    awardedClips: null,
    concerts: [{ approvedClips: 2 }],
    honoraria: [
      { approvedClips: 0.5, selfReportedGender: "Kvinde" },
      { approvedClips: 0.5, selfReportedGender: "non-binær" },
      { approvedClips: 0.5, selfReportedGender: "" },
    ],
  });
  assert.equal(csv, '\uFEFF"Nøgletal";"Antal"\r\n"Bevilgede klip";""\r\n"Godkendte klip";"2"\r\n' +
    '"Resterende klip";""\r\n"Klip – mænd";"0"\r\n"Klip – kvinder";"0,5"\r\n"Klip – non-binær";"0,5"\r\n' +
    '"Klip – uoplyst/andet";"0,5"\r\n"Difference koncert-/musikerniveau";"0,5"\r\n');
});

test("Revisor keeps actual and agreed amounts separate and only includes rows with a contract", () => {
  const record = {
    voucherNumber: "DEMO-V1", contractId: "DEMO-C1", performedOn: "2026-06-30",
    venue: "Example Venue", act: "Example Act", musicianName: "Example Musician",
    recipientId: "310200-0000", paymentCategory: "B-indkomst", agreedAmountMinor: 125000,
    paidAmountMinor: null, paidOn: "", invoiceNumber: "", vatMinor: null, paymentReference: "",
    reportingStatus: "Afventer", source: "Fictional rehearsal", notes: "=1+2", payee: "Example Musician",
  };
  const csv = accountantWorkbookCsv([record, { ...record, contractId: "", voucherNumber: "EXCLUDED" }]);
  assert.match(csv, /"1250,00";"";""/);
  assert.match(csv, /"'=1\+2"/);
  assert.doesNotMatch(csv, /EXCLUDED/);
  assert.equal(csv.trimEnd().split("\r\n").length, 2);
});
