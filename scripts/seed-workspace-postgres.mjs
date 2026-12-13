import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { sealMigrationBaseline } from "../lib/workspace-migration.ts";
import { openRecord, payoutContext, sealRecord, stateContext, workspaceEncryptionKeys } from "../lib/workspace-db-codec.ts";
import { workspaceDatabase } from "../lib/workspace-db-http.ts";

async function seed(venue, input) {
  if (!venue || !input || process.argv.length !== 4)
    throw Error("Provide the approved venue and protected source file.");
  const source = JSON.parse(await readFile(input, "utf8"));
  const keys = workspaceEncryptionKeys();
  // Reuse the baseline import's source validation before writing operational rows.
  const baseline = sealMigrationBaseline(venue, source, keys);
  if (!source.workspace.auth?.email || !source.workspace.auth.passwordHash)
    throw Error("The current administrator account must be included.");
  const { revision } = baseline;
  const query = workspaceDatabase(process.env.STAGEBOOK_SEED_DATABASE_URL, "seed");
  const workspace = sealRecord(source.workspace, keys.workspace, stateContext(venue, revision));
  const payouts = source.payoutRecords.map(({ reference, musicianId, details }) => ({
    reference, musician_id: musicianId, envelope: sealRecord(details, keys.payout, payoutContext(venue, reference, musicianId)),
  }));
  await query(
    `WITH seeded AS (
       INSERT INTO stagebook_workspace.state (venue_id, revision, initialized, envelope)
       VALUES ($1, $2, true, $3::jsonb) ON CONFLICT (venue_id) DO NOTHING
       RETURNING venue_id
     )
     INSERT INTO stagebook_workspace.payouts (venue_id, reference, musician_id, envelope)
     SELECT seeded.venue_id, record.reference, record.musician_id, record.envelope
     FROM seeded CROSS JOIN jsonb_to_recordset($4::jsonb)
       AS record(reference text, musician_id text, envelope jsonb)`,
    [venue, revision, JSON.stringify(workspace), JSON.stringify(payouts)],
  );

  const [stored] = await query(
    "SELECT revision, initialized, envelope FROM stagebook_workspace.state WHERE venue_id=$1", [venue]);
  if (!stored || Number(stored[0]) !== revision || !["t", "true"].includes(stored[1]) ||
      !isDeepStrictEqual(openRecord(JSON.parse(stored[2]), keys.workspaceRing, stateContext(venue, revision)), source.workspace))
    throw Error("The existing workspace differs from the intended snapshot.");
  const loaded = await query(
    "SELECT reference, musician_id, envelope FROM stagebook_workspace.payouts WHERE venue_id=$1 ORDER BY reference", [venue]);
  const restored = new Map(loaded.map(([reference, musicianId, envelope]) => [reference, {
    musicianId, details: openRecord(JSON.parse(envelope), keys.payoutRing, payoutContext(venue, reference, musicianId)),
  }]));
  if (restored.size !== source.payoutRecords.length || source.payoutRecords.some(({ reference, musicianId, details }) =>
    !isDeepStrictEqual(restored.get(reference), { musicianId, details })))
    throw Error("The existing payout records differ from the intended snapshot.");
  console.log("The PostgreSQL workspace and payout records match the protected source.");
}

try {
  await seed(process.argv[2], process.argv[3]);
} catch {
  console.error("Operational import stopped. Check the protected snapshot, venue scope, encryption keys, and initial revision.");
  process.exitCode = 1;
}
