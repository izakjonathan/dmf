import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { openMigrationBaseline, sealMigrationBaseline } from "../lib/workspace-migration.ts";

function key(name) {
  const value = process.env[name];
  if (!value || !/^[\da-f]{64}$/i.test(value)) throw new Error("Missing migration encryption key.");
  return Buffer.from(value, "hex");
}

async function run() {
  const [venueId, input, ...extra] = process.argv.slice(2);
  if (!venueId || !input || extra.length) throw new Error("Expected venue ID and a protected source file.");
  const connection = process.env.STAGEBOOK_IMPORT_DATABASE_URL;
  const url = connection && URL.parse(connection);
  if (!url || !["postgres:", "postgresql:"].includes(url.protocol) || url.port ||
      !url.hostname.endsWith(".neon.tech") || !/^stagebook_workspace_import_[a-z0-9_]+$/.test(url.username))
    throw new Error("A restricted Neon import connection is required.");
  const keys = { workspace: key("STAGEBOOK_MIGRATION_KEY"), payout: key("STAGEBOOK_PAYOUT_MIGRATION_KEY") };
  const source = JSON.parse(await readFile(input, "utf8"));
  const baseline = sealMigrationBaseline(venueId, source, keys);
  async function query(query, params) {
    const response = await fetch("https://" + url.hostname + "/sql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": connection,
        "Neon-Raw-Text-Output": "true",
        "Neon-Array-Mode": "true",
      },
      body: JSON.stringify({ query, params }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error("The database rejected the migration request.");
    const result = await response.json();
    if (!Array.isArray(result.rows)) throw new Error("Unexpected migration response.");
    return result.rows;
  }
  await query(
    `INSERT INTO stagebook_migration.baselines
       (venue_id, revision, format_version, workspace_envelope, payout_envelope, archive_envelope)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (venue_id) DO NOTHING`,
    [venueId, String(baseline.revision), "1", ...[baseline.workspace, baseline.payout, baseline.archive].map(value => JSON.stringify(value))],
  );
  const [row] = await query(
    `SELECT revision, format_version, workspace_envelope, payout_envelope, archive_envelope
       FROM stagebook_migration.baselines WHERE venue_id=$1`,
    [venueId],
  );
  if (!row) throw new Error("No baseline found for the approved venue.");
  const restored = openMigrationBaseline({
    venueId, revision: Number(row[0]), formatVersion: Number(row[1]),
    workspace: JSON.parse(row[2]), payout: JSON.parse(row[3]), archive: JSON.parse(row[4]),
  }, keys);
  if (!isDeepStrictEqual(restored, source)) throw new Error("An existing migration baseline differs from this source.");
  console.log("The encrypted baseline matches the source.");
}

try {
  await run();
} catch {
  // Inputs, database details, identifiers and decrypted values must never enter logs.
  console.error("Migration stopped. Check input completeness, key configuration, venue scope and the existing baseline.");
  process.exitCode = 1;
}
