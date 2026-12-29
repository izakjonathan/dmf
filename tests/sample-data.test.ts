import assert from "node:assert/strict";
import test from "node:test";
import { hasSampleData, sampleRecipient, sampleWorkspace } from "../lib/demo-store.ts";
import { demoWorkspace } from "../lib/model.ts";
import { operationalDatabase } from "../lib/workspace-db.ts";
import { openRecord, sealRecord, stateContext, type PayoutRow } from "../lib/workspace-db-codec.ts";

test("sample data replaces everything but the login, through the encrypted store", async t => {
  const venue = crypto.randomUUID(), workspaceKey = "a".repeat(64), key = Buffer.from(workspaceKey, "hex");
  const settings = { STAGEBOOK_WORKSPACE_KEY: workspaceKey, STAGEBOOK_PAYOUT_KEY: "b".repeat(64),
    STAGEBOOK_WORKSPACE_DATABASE_URL: "postgresql://stagebook_workspace_runtime_fixture:fictional@stagebook-fixture.neon.tech/workspace" };
  for (const [name, value] of Object.entries(settings)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  let state = demoWorkspace();
  state.revision = 1805;
  state.venue.name = "Earlier Venue";
  state.musicians = [{ ...state.musicians[0], id: crypto.randomUUID(), name: "Earlier Musician" }];
  state.payments = [];
  state.bookings = [];
  state.auth = { email: "owner@venue.test", passwordHash: "salt:hash", sessions: "current" };
  const payouts = new Map<string, PayoutRow>();
  const json = (rows: unknown[]) => Response.json({ rows });
  t.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, options?: RequestInit) => {
    const { query, params } = JSON.parse(String(options?.body));
    if (query.startsWith("SELECT venue_id, revision")) return json([[venue, String(state.revision), JSON.stringify(sealRecord(state, key, stateContext(venue, state.revision)))]]);
    if (query.startsWith("SELECT stagebook_workspace.commit_state")) {
      state = openRecord(JSON.parse(params[2]), key, stateContext(venue, state.revision + 1));
      for (const row of JSON.parse(params[3]) as PayoutRow[]) payouts.set(row.reference, row);
      return json([["true"]]);
    }
    if (query.startsWith("SELECT reference, musician_id")) return json((JSON.parse(params[0]) as string[]).flatMap(ref => {
      const row = payouts.get(ref);
      return row ? [[ref, row.musician_id, JSON.stringify(row.envelope)]] : [];
    }));
    if (query.startsWith("INSERT INTO stagebook_workspace.audit")) return json([]);
    assert.fail("Unexpected fictional database query.");
  });
  const db = operationalDatabase();
  const before = (await db.current()).state;
  assert.equal(hasSampleData(before), false);
  const sample = sampleWorkspace(before);
  sample.revision++;
  await db.write(sample, before.revision);

  assert.equal(state.revision, 1806);
  assert.deepEqual(state.auth, before.auth);
  assert.ok(hasSampleData(state) && state.bookings!.length > 70 && state.contracts!.length > 100 && state.payments.length > 100);
  assert.doesNotMatch(JSON.stringify(state), /Earlier/);
  assert.equal(state.bookingMail?.length ?? 0, 0);
  const details = async (act: string, name: string) => {
    const booking = state.bookings!.findLast(item => item.act === act && item.members.some(member => member.name === name && !member.paymentId))!;
    const member = booking.members.find(item => item.name === name)!;
    return (await db.sensitiveView({ bookingId: booking.id, memberId: member.id, mode: "reveal" })).records[0] as { account?: string; changedSince?: string };
  };
  assert.equal((await details("Copper Street", "Emil Berg")).account, "0000000002");
  assert.equal((await details("Copper Street", "Noah Jensen")).account, "");
  assert.ok((await details("Clara Voss", "Clara Voss")).changedSince);
});

test("only a made-up address on a sample show is left without email", () => {
  const sample = "00000000-0000-4000-9000-000000000001", real = crypto.randomUUID();
  assert.ok(sampleRecipient(sample, "contact@example.test") && sampleRecipient(sample, "musician1@example.com"));
  assert.ok(!sampleRecipient(sample, "someone@myexample.com") && !sampleRecipient(sample, "band@icloud.com"));
  assert.equal(sampleRecipient(real, "contact@example.test"), false);
});
