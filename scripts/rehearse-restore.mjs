// Proves that a backup can be restored: backs up a made-up workspace with the app's own code, damages the
// database, runs the restore statements and opens the result with the app's own code.
// Needs an empty local PostgreSQL with db/workspace/00*.sql and db/control/00*.sql applied, named by the usual PG* variables.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { directoryQueries, directoryScope, directoryWriteQueries } from "../app/control/directory-queries.ts";
import { seedWorkspace } from "../lib/demo-store.ts";
import { payoutContext, payoutKeys, sealRecord, stateContext } from "../lib/workspace-db-codec.ts";

const host = process.env.PGHOST ?? "";
assert.ok(host.startsWith("/") || ["localhost", "127.0.0.1"].includes(host), "Set PGHOST to a local test database.");

const venue = randomUUID();
const role = "stagebook_workspace_runtime_rehearsal";
const password = randomBytes(16).toString("hex");
const workspaceKey = randomBytes(32), payoutKey = randomBytes(32);
const settings = {
  STAGEBOOK_STORAGE: "postgres", STAGEBOOK_WORKSPACE_KEY: workspaceKey.toString("hex"), STAGEBOOK_PAYOUT_KEY: payoutKey.toString("hex"),
  STAGEBOOK_WORKSPACE_KEY_PREVIOUS: "", STAGEBOOK_PAYOUT_KEY_PREVIOUS: "",
  STAGEBOOK_WORKSPACE_DATABASE_URL: `postgresql://${role}:${password}@rehearsal.neon.tech/workspace`,
  BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_rehearsal_" + "x".repeat(24),
};
Object.assign(process.env, settings);

const quote = value => value === null || value === undefined ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
function psql(sql, login = {}) {
  const output = execFileSync("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-A", "-t", "-F", "\x1f", "-R", "\x1e", "-P", "null=\x1d", "-f", "-"],
    { input: sql, encoding: "utf8", env: { ...process.env, ...login }, maxBuffer: 1e8 }).replace(/\n$/, "");
  return output ? output.split("\x1e").map(line => line.split("\x1f").map(value => value === "\x1d" ? null : value)) : [];
}
// The app speaks to Neon and the file store over HTTPS. Here the queries go to the local database, as the
// app's own restricted login, and the files stay in memory.
const files = new Map();
globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === "rehearsal.neon.tech") {
    const { query, params } = JSON.parse(options.body);
    const sql = query.replace(/\$(\d+)/g, (_, index) => quote(params[index - 1]));
    return Response.json({ rows: psql(sql + ";", { PGUSER: role, PGPASSWORD: password }) });
  }
  assert.match(url.hostname + url.pathname, /blob/, "Unexpected address: " + url.hostname);
  const path = url.searchParams.get("pathname") ?? url.pathname.slice(1);
  const about = pathname => ({ url: "https://x.private.blob.vercel-storage.com/" + pathname, downloadUrl: "https://x.private.blob.vercel-storage.com/" + pathname,
    pathname, size: 1, uploadedAt: new Date().toISOString(), etag: "tag", contentType: "application/json", contentDisposition: "" });
  if (options?.method === "PUT") {
    files.set(path, typeof options.body === "string" ? options.body : await new Response(options.body).text());
    return Response.json(about(path));
  }
  if (url.searchParams.has("prefix")) return Response.json({ hasMore: false, blobs: [...files.keys()].map(about) });
  return new Response(files.get(path), { headers: { "content-type": "application/json", etag: "tag", "last-modified": new Date().toUTCString(), "content-length": "1" } });
};

// A workspace whose payout details live in their own table, as in production.
const original = seedWorkspace();
original.revision = 41;
original.barSales = { [original.bookings[0].date]: { amount: 1845050, source: "manual", by: "Sample Manager", at: "2026-12-23T03:00:00.000Z" } };
const payouts = original.musicians.map(person => {
  person.sensitiveRef = randomUUID();
  const details = Object.fromEntries(payoutKeys.map(key => [key, String(person[key] ?? "")]));
  for (const key of payoutKeys) delete person[key];
  return { reference: person.sensitiveRef, musicianId: person.id, details };
});
for (const booking of original.bookings) for (const member of booking.members)
  member.sensitiveRef = original.musicians.find(person => person.id === member.musicianId).sensitiveRef;

const json = value => quote(JSON.stringify(value)) + "::jsonb";
const scope = () => psql(`DELETE FROM stagebook_workspace.scope WHERE login_role = '${role}';
  INSERT INTO stagebook_workspace.scope VALUES ('${role}', '${venue}');`);
psql(`DROP ROLE IF EXISTS ${role};
  CREATE ROLE ${role} LOGIN PASSWORD '${password}'; GRANT stagebook_workspace_access TO ${role};
  INSERT INTO stagebook_workspace.state VALUES ('${venue}', 41, true, ${json(sealRecord(original, workspaceKey, stateContext(venue, 41)))});
  ${payouts.map(row => `INSERT INTO stagebook_workspace.payouts VALUES ('${venue}', '${row.reference}', '${row.musicianId}',
    ${json(sealRecord(row.details, payoutKey, payoutContext(venue, row.reference, row.musicianId)))});`).join("\n")}`);
scope();

const { backupWorkspace } = await import("../lib/workspace-backup.ts");
const { operationalDatabase } = await import("../lib/workspace-db.ts");
const database = operationalDatabase();
const plain = value => JSON.parse(JSON.stringify(value));

async function expectOriginal(when) {
  const { state } = await database.current();
  assert.deepEqual(plain(state), plain(original), when + ": the workspace differs");
  for (const row of payouts) {
    const [record] = (await database.sensitiveView({ musicianId: row.musicianId, mode: "reveal" })).records;
    for (const key of payoutKeys) assert.equal(record[key], row.details[key], when + ": payout details differ");
  }
}

// The musician directory, written and read with the app's own queries and restricted role.
const actor = "rehearsal-" + randomUUID();
const directory = { venue: { id: randomUUID(), name: "Rehearsal's venue" }, member: { actor, role: "admin" },
  bands: ["A band", "O'Band"].map(name => ({ id: randomUUID(), name })), musicians: [] };
directory.musicians = [["Ada", "Drums", "Knows\nthe way"], ["Bo", "", ""]].map(([name, instrument, note], index) =>
  ({ id: randomUUID(), name, instrument, note, bandIds: directory.bands.slice(index).map(band => band.id).sort() }));
const asApp = queries => psql(["BEGIN;", "SET LOCAL ROLE stagebook_control_runtime;", "\\o /dev/null", ...directoryScope(actor, directory.venue.id), "\\o", ...queries, "COMMIT;"]
  .map(item => typeof item === "string" ? item : item.query.replace(/\$(\d+)/g, (_, index) => quote(item.params[index - 1])) + ";").join("\n"));
const readDirectory = () => ({
  bands: asApp([directoryQueries[0]]).map(([id, name]) => ({ id, name })),
  musicians: asApp([directoryQueries[1]]).map(([id, name, instrument, note, bands]) => ({ id, name, instrument, note, bandIds: JSON.parse(bands) })),
});
const expectDirectory = when => assert.deepEqual(readDirectory(), { bands: directory.bands, musicians: directory.musicians }, when + ": the directory differs");
psql(`INSERT INTO stagebook_control.venues VALUES ('${directory.venue.id}', ${quote(directory.venue.name)});
  INSERT INTO stagebook_control.memberships VALUES ('${directory.venue.id}', '${actor}', 'admin');`);
for (const band of directory.bands) asApp(directoryWriteQueries(directory.venue.id, { kind: "band", create: true, ...band }));
for (const person of directory.musicians) asApp(directoryWriteQueries(directory.venue.id, { kind: "musician", create: true, ...person }));

const folder = mkdtempSync(join(tmpdir(), "stagebook-restore-"));
try {
  await expectOriginal("Before");
  expectDirectory("Before");
  await backupWorkspace(new Date(), directory);
  const file = join(folder, "backup.json");
  writeFileSync(file, [...files.values()][0]);
  const restore = () => psql(execFileSync(process.execPath, ["--experimental-strip-types", "scripts/check-backup.mjs", file, "--sql"], { encoding: "utf8" }));

  // 1. Someone empties the workspace, and nobody notices until several saves later.
  const damaged = { ...original, musicians: [], bookings: [], revision: 45 };
  psql(`UPDATE stagebook_workspace.state SET revision = 45, envelope = ${json(sealRecord(damaged, workspaceKey, stateContext(venue, 45)))} WHERE venue_id = '${venue}';
    DELETE FROM stagebook_workspace.payouts WHERE venue_id = '${venue}' AND reference = '${payouts[0].reference}';`);
  await assert.rejects(expectOriginal("Damaged"));
  restore();
  await expectOriginal("After damage");

  // 2. The whole database is lost, and the backup goes into a new, empty one.
  psql(`DELETE FROM stagebook_workspace.audit WHERE venue_id = '${venue}'; DELETE FROM stagebook_workspace.payouts WHERE venue_id = '${venue}';
    DELETE FROM stagebook_workspace.state WHERE venue_id = '${venue}'; DELETE FROM stagebook_workspace.scope WHERE login_role = '${role}';`);
  await assert.rejects(database.current());
  restore();
  scope();
  await expectOriginal("After a total loss");

  // The directory: first one damaged musician, then everything lost.
  const restoreDirectory = () => psql(execFileSync(process.execPath, ["--experimental-strip-types", "scripts/check-backup.mjs", file, "--directory-sql"], { encoding: "utf8" }));
  asApp(directoryWriteQueries(directory.venue.id, { kind: "musician", create: false, ...directory.musicians[0], name: "Wrong", bandIds: [] }));
  assert.throws(() => expectDirectory("Damaged"));
  restoreDirectory();
  expectDirectory("After damage");
  psql(["band_members", "musicians", "bands", "memberships"].map(table => `DELETE FROM stagebook_control.${table} WHERE venue_id = '${directory.venue.id}';`).join("\n")
    + `DELETE FROM stagebook_control.venues WHERE id = '${directory.venue.id}';`);
  assert.throws(() => expectDirectory("Lost"));
  restoreDirectory();
  expectDirectory("After a total loss");

  // 3. Stagebook can save again on top of the restored data.
  const { state } = await database.current();
  state.venue.name = "Restored venue";
  state.revision++;
  await database.write(state, 41);
  assert.equal((await database.current()).state.venue.name, "Restored venue");
  console.log(`Restored ${original.bookings.length} bookings, ${original.musicians.length} musicians, ${payouts.length} payout records and a directory of ${directory.musicians.length}, after damage and after a total loss.`);
} finally {
  rmSync(folder, { recursive: true, force: true });
}
