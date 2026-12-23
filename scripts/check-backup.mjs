// Checks a downloaded backup, and with --sql prints the statements that put it back.
// Usage: node --experimental-strip-types scripts/check-backup.mjs <file.json> [--sql]
// Needs STAGEBOOK_WORKSPACE_KEY and STAGEBOOK_PAYOUT_KEY. The output holds sealed records only, never a key.
import { readFileSync } from "node:fs";
import { checkBackup } from "../lib/workspace-backup.ts";

const [file, mode] = process.argv.slice(2);
if (!file) throw Error("Name the backup file.");
const text = readFileSync(file, "utf8");
const counts = checkBackup(text);
if (mode !== "--sql") console.log("This backup opens with your keys:", counts);
else {
  const backup = JSON.parse(text);
  const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
  console.log("BEGIN;");
  // The workspace comes first: payout records refer to it, and in a new database it does not exist yet.
  console.log(`INSERT INTO stagebook_workspace.state (venue_id, revision, initialized, envelope) VALUES (${quote(backup.venue)}, ${Number(backup.revision)}, ${Boolean(backup.initialized)}, ${quote(JSON.stringify(backup.envelope))}::jsonb) ON CONFLICT (venue_id) DO UPDATE SET revision = excluded.revision, initialized = excluded.initialized, envelope = excluded.envelope, updated_at = now();`);
  for (const row of backup.payouts)
    console.log(`INSERT INTO stagebook_workspace.payouts (venue_id, reference, musician_id, envelope) VALUES (${quote(backup.venue)}, ${quote(row.reference)}, ${quote(row.musician_id)}, ${quote(JSON.stringify(row.envelope))}::jsonb) ON CONFLICT (venue_id, reference) DO UPDATE SET musician_id = excluded.musician_id, envelope = excluded.envelope;`);
  console.log("COMMIT;");
}
