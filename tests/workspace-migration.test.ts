import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { demoWorkspace } from "../lib/model.ts";
import { makeEindkomstFile } from "../lib/eindkomst.ts";
import { buildHonorariumReport, honorariumReviewCsv } from "../lib/tax-report.ts";
import { openMigrationBaseline, sealMigrationBaseline } from "../lib/workspace-migration.ts";

const venue = "fe3d352c-e62a-4bdb-831e-ac31ba1bcb51";
type MigrationSource = Parameters<typeof sealMigrationBaseline>[1];
function fixture(): MigrationSource {
  const workspace = demoWorkspace();
  for (const profile of workspace.musicians) {
    profile.registration = "";
    profile.account = "";
  }
  const musician = workspace.musicians[0];
  Object.assign(musician, { cpr: "", registration: "", account: "", sensitiveRef: "synthetic-reference" });
  workspace.payments = [{
    id: "099a0163-5fc0-4b54-a42e-c659b23837cc", musicianId: musician.id,
    name: musician.name, band: musician.band, venue: workspace.venue.name,
    paidOn: "2026-01-03", performedOn: "2025-12-30", recordedAt: "2026-01-03T15:00:00Z",
    reference: "Fixture honorarium", amount: 315025, notes: "", kind: "Payment",
  }];
  return {
    workspace,
    payoutRecords: [{
      reference: musician.sensitiveRef!, musicianId: musician.id,
      details: { cpr: "010190-1234", registration: "0375", account: "000123456", iban: "", mobilePayNumber: "" },
    }],
    archive: {
      auditRows: [["2026-01-03", "Recorded payment", "synthetic-staff"]],
      reportTemplates: [{ filename: "fixture.xls", bytesBase64: Buffer.from([0xaa, 0x00, 0xff]).toString("base64") }],
    },
  };
}

test("a sealed baseline round-trips the records and generates the same reporting bytes", async () => {
  const source = fixture();
  const keys = { workspace: randomBytes(32), payout: randomBytes(32) };
  const baseline = sealMigrationBaseline(venue, source, keys);
  const serialized = JSON.stringify(baseline);
  assert.doesNotMatch(serialized, /010190|000123456|Fixture honorarium|fixture\.xls|synthetic-staff/);
  const restored = openMigrationBaseline(JSON.parse(serialized), keys);
  assert.deepEqual(restored, JSON.parse(JSON.stringify(source)));
  assert.equal(restored.payoutRecords[0].details.account, "000123456");

  const review = (data: typeof source) => honorariumReviewCsv(buildHonorariumReport(data.workspace.payments, { year: "2026", month: "", venue: "" }));
  assert.equal(review(restored), review(source));
  const eindkomst = (data: typeof source) => makeEindkomstFile({
    payer: "12345678", reporter: "23456789", mode: "T", today: "2026-12-10",
    entries: data.workspace.payments.map(payment => ({
      id: payment.id, musicianId: payment.musicianId,
      recipientCpr: data.payoutRecords.find(record => record.musicianId === payment.musicianId)!.details.cpr,
      periodStart: payment.performedOn, periodEnd: payment.performedOn, paidOn: payment.paidOn,
      amount: payment.amount, approved: true,
    })),
  });
  assert.equal((await eindkomst(restored)).csv, (await eindkomst(source)).csv);
});

test("incomplete or misassigned payout records and legacy inline secrets fail closed", () => {
  const keys = { workspace: randomBytes(32), payout: randomBytes(32) };
  const source = fixture();
  assert.throws(() => sealMigrationBaseline(venue, { ...source, payoutRecords: [] }, keys), /reference/);
  assert.throws(() => sealMigrationBaseline(venue, { ...source, payoutRecords: [...source.payoutRecords, ...source.payoutRecords] }, keys), /duplicate/);
  source.payoutRecords[0].musicianId = "different-musician";
  assert.throws(() => sealMigrationBaseline(venue, source, keys), /different musician/);
  source.workspace.musicians[0].account = "01234";
  assert.throws(() => sealMigrationBaseline(venue, source, keys), /Separate legacy payout fields/);
});

test("the encryption binds each section to the venue and revision and requires separate keys", () => {
  const keys = { workspace: randomBytes(32), payout: randomBytes(32) };
  const baseline = sealMigrationBaseline(venue, fixture(), keys);
  assert.throws(() => openMigrationBaseline({ ...baseline, revision: baseline.revision + 1 }, keys));
  assert.throws(() => openMigrationBaseline({ ...baseline, venueId: "c1875b16-03af-4867-8fa5-e053b56c852a" }, keys));
  assert.throws(() => openMigrationBaseline({ ...baseline, payout: baseline.archive }, keys));
  assert.throws(() => openMigrationBaseline(baseline, { ...keys, payout: randomBytes(32) }));
  assert.throws(() => sealMigrationBaseline(venue, fixture(), { workspace: keys.workspace, payout: keys.workspace }), /separate/);
});
