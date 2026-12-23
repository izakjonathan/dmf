import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { empty } from "../lib/model.ts";
import { payoutContext, sealRecord, stateContext } from "../lib/workspace-db-codec.ts";
import { backupWorkspace, checkBackup, lastBackup, type DirectoryCopy } from "../lib/workspace-backup.ts";

const key = "a".repeat(64), payoutKey = "b".repeat(64);
const venue = "a187235e-7505-4bdd-9a7f-d52fb22e7b6e";

function fixture(lost = false) {
  const state = empty();
  state.revision = 7;
  state.musicians = [{ id: "musician", email: "fictional@example.test", sensitiveRef: "reference" } as (typeof state.musicians)[number]];
  const details = { cpr: "", registration: "1234", account: "12345678", iban: "", mobilePayNumber: "" };
  return {
    venue, revision: 7, initialized: true, envelope: sealRecord(state, Buffer.from(key, "hex"), stateContext(venue, 7)),
    payouts: lost ? [] : [{ reference: "reference", musician_id: "musician",
      envelope: sealRecord(details, Buffer.from(payoutKey, "hex"), payoutContext(venue, "reference", "musician")) }],
  };
}
const directory: DirectoryCopy = {
  venue: { id: "00000000-0000-4000-8000-000000000011", name: "Fictional venue" }, member: { actor: "fictional-user", role: "admin" },
  bands: [{ id: "00000000-0000-4000-8000-000000000041", name: "Fictional band" }],
  musicians: [{ id: "00000000-0000-4000-8000-000000000021", name: "Fictional O'Player", instrument: "Guitar", note: "Private note", bandIds: ["00000000-0000-4000-8000-000000000041"] }],
};
function settings(t: test.TestContext) {
  const values = { STAGEBOOK_WORKSPACE_KEY: key, STAGEBOOK_PAYOUT_KEY: payoutKey, STAGEBOOK_STORAGE: "postgres",
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_fictional_" + "x".repeat(24),
    STAGEBOOK_WORKSPACE_DATABASE_URL: "postgresql://stagebook_workspace_runtime_fixture:fictional@stagebook-fixture.neon.tech/workspace" };
  for (const [name, value] of Object.entries(values)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  return values;
}

test("the daily backup is verified, read back, kept 35 days, and never contains readable records", async t => {
  settings(t);
  const store = new Map<string, string>([["backups/stagebook-2026-11-01.json", "old"], ["backups/stagebook-2026-12-20.json", "recent"], ["backups/notes.txt", "other"]]);
  let row: unknown = fixture(), damaged = false;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === "stagebook-fixture.neon.tech") return Response.json({ rows: [[JSON.stringify(row)]] });
    const method = options?.method ?? "GET";
    const path = url.searchParams.get("pathname") ?? url.pathname.slice(1);
    const about = (pathname: string) => ({ url: "https://x.private.blob.vercel-storage.com/" + pathname, downloadUrl: "https://x.private.blob.vercel-storage.com/" + pathname,
      pathname, size: 1, uploadedAt: "2026-12-23T07:10:00.000Z", etag: "tag", contentType: "application/json", contentDisposition: "" });
    if (method === "PUT") {
      const body = options?.body;
      store.set(path, damaged ? "damaged" : typeof body === "string" ? body : await new Response(body as BodyInit).text());
      return Response.json(about(path));
    }
    if (method === "POST") {
      for (const item of JSON.parse(String(options?.body)).urls) store.delete(new URL(item).pathname.slice(1));
      return Response.json(null);
    }
    if (url.searchParams.has("prefix")) return Response.json({ hasMore: false, blobs: [...store.keys()].map(about) });
    return new Response(store.get(path), { headers: { "content-type": "application/json", etag: "tag", "last-modified": new Date().toUTCString(), "content-length": "1" } });
  });
  const counts = await backupWorkspace(new Date("2026-12-23T07:10:00Z"), directory);
  assert.deepEqual(counts.directory, { bands: 1, musicians: 1 });
  assert.deepEqual({ musicians: counts.musicians, payouts: counts.payouts, revision: counts.revision }, { musicians: 1, payouts: 1, revision: 7 });
  const saved = store.get("backups/stagebook-2026-12-23.json")!;
  assert.doesNotMatch(saved, /fictional@example|12345678|O'Player|Private note|Fictional/);
  assert.deepEqual([...store.keys()].sort(), ["backups/notes.txt", "backups/stagebook-2026-12-20.json", "backups/stagebook-2026-12-23.json"]);
  assert.equal((await lastBackup())?.at, "2026-12-23T07:10:00.000Z");

  const file = join(mkdtempSync(join(tmpdir(), "stagebook-")), "copy.json");
  writeFileSync(file, saved);
  const sql = execFileSync(process.execPath, ["--experimental-strip-types", "scripts/check-backup.mjs", file, "--directory-sql"], { encoding: "utf8" });
  assert.match(sql, /^BEGIN;\nINSERT INTO stagebook_control\.venues .*\nINSERT INTO stagebook_control\.memberships .*\nINSERT INTO stagebook_control\.bands .*\nINSERT INTO stagebook_control\.musicians .*'Fictional O''Player'.*\nINSERT INTO stagebook_control\.band_members .*\nCOMMIT;\n$/);
  await assert.rejects(backupWorkspace(new Date("2026-12-23T08:10:00Z"), { ...directory, bands: [] }), /missing bands/);
  assert.equal((await backupWorkspace(new Date("2026-12-21T07:10:00Z"))).directory, null);
  store.delete("backups/stagebook-2026-12-21.json");

  damaged = true;
  await assert.rejects(backupWorkspace(new Date("2026-12-24T07:10:00Z")), /read back/);
  damaged = false;
  row = fixture(true);
  await assert.rejects(backupWorkspace(new Date("2026-12-25T07:10:00Z")), /missing payout/);
  assert.equal(store.has("backups/stagebook-2026-12-25.json"), false);
});

test("a downloaded backup can be checked and turned into restore statements", t => {
  const env = settings(t);
  const text = JSON.stringify({ format: "stagebook-backup-v1", takenAt: "2026-12-23T07:10:00.000Z", ...fixture() });
  assert.equal(checkBackup(text).revision, 7);
  process.env.STAGEBOOK_WORKSPACE_KEY = "c".repeat(64);
  assert.throws(() => checkBackup(text));
  const file = join(mkdtempSync(join(tmpdir(), "stagebook-")), "copy.json");
  writeFileSync(file, text);
  const sql = execFileSync(process.execPath, ["--experimental-strip-types", "scripts/check-backup.mjs", file, "--sql"], { env: { ...process.env, ...env }, encoding: "utf8" });
  assert.match(sql, /^BEGIN;\nINSERT INTO stagebook_workspace\.state .*, 7, true, .*\nINSERT INTO stagebook_workspace\.payouts .*\nCOMMIT;\n$/);
  assert.doesNotMatch(sql, new RegExp(key + "|" + payoutKey));
});
