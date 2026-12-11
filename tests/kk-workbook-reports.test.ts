import assert from "node:assert/strict";
import test from "node:test";
import { kkWorkbookCsv, type GrantConcert } from "../lib/kk-workbook-reports.ts";

const base: GrantConcert = {
  contractId: "june",
  performedOn: "2026-06-30",
  act: "Fictional Duo",
  venue: "Example Venue",
  ticketPriceMinor: 0,
  entranceIncomeMinor: null,
  musicianCount: 2,
  tookPlace: true,
  approvedClips: 1.5,
};
const concerts = [
  base,
  { ...base, contractId: "july", performedOn: "2026-07-01", musicianCount: 0, ticketPriceMinor: null },
  { ...base, contractId: "outside", performedOn: "2027-01-01" },
  { ...base, contractId: "cancelled", tookPlace: false },
  { ...base, contractId: "no-clip", approvedClips: 0 },
];
const honoraria = [
  { contractId: "june", paidAmountMinor: 315025 },
  { contractId: "june", paidAmountMinor: 2050 },
  { contractId: "june", paidAmountMinor: -1025 },
  { contractId: "june", paidAmountMinor: null },
  { contractId: "july", paidAmountMinor: 10000 },
  { contractId: "cancelled", paidAmountMinor: 50000 },
  { contractId: "unrelated", paidAmountMinor: 50000 },
];

test("the Copenhagen reports follow the source templates and concert date period boundary", () => {
  const header = '\uFEFF"Dag og måned";"Kunstnere/ensembler og evt. koncertsted";"Billetpris";"Entréindtægt";"Honorarudgifter";"Antal musikere";"Anvendte klip";"Honorar pr. musiker"\r\n';
  const june = '"30.06";"Fictional Duo – Example Venue";"0,00";"";"3160,50";"2";"1,5";"1580,25"\r\n';
  const july = '"01.07";"Fictional Duo – Example Venue";"";"";"100,00";"0";"1,5";""\r\n';
  assert.equal(kkWorkbookCsv(concerts, honoraria, "2026", "first-half"), header + june);
  assert.equal(kkWorkbookCsv(concerts, honoraria, "2026", "annual"), header + june + july);
});

test("missing and duplicate eligible contract IDs fail, and untrusted text is escaped", () => {
  assert.throws(() => kkWorkbookCsv([base, base], honoraria, "2026", "annual"), /duplicate/);
  assert.throws(() => kkWorkbookCsv([{ ...base, contractId: "" }], [], "2026", "annual"), /missing/);
  assert.match(kkWorkbookCsv([{ ...base, act: '=1+2 "Demo"' }], [], "2026", "annual"), /"'=1\+2 ""Demo"" – Example Venue"/);
});

test("honorarium per musician rounds half an øre away from zero", () => {
  for (const [amount, expected] of [[3, '"0,02"'], [-3, '"-0,02"']] as const) {
    const row = kkWorkbookCsv([base], [{ contractId: base.contractId, paidAmountMinor: amount }], "2026", "annual");
    assert.ok(row.endsWith(";" + expected + "\r\n"));
  }
});
