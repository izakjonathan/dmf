// Checks a downloaded backup, and with --sql prints the statements that put it back.
// With --directory-sql it prints the statements for the musician directory, which has a database of its own.
// Usage: node --experimental-strip-types scripts/check-backup.mjs <file.json> [--sql | --directory-sql]
// Needs STAGEBOOK_WORKSPACE_KEY and STAGEBOOK_PAYOUT_KEY. The output never holds a key. --sql prints sealed
// records only, but --directory-sql prints readable names and notes: keep that file private.
import { readFileSync } from "node:fs";
import { checkBackup, openDirectory } from "../lib/workspace-backup.ts";

const [file, mode] = process.argv.slice(2);
if (!file) throw Error("Name the backup file.");
const text = readFileSync(file, "utf8");
const counts = checkBackup(text);
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
if (mode === "--directory-sql") {
  const directory = openDirectory(JSON.parse(text));
  if (!directory) throw Error("This backup has no musician directory.");
  const { venue, member, bands, musicians } = directory;
  const insert = (table, columns, values, conflict) =>
    console.log(`INSERT INTO stagebook_control.${table} (${columns}) VALUES (${values.map(quote).join(", ")}) ON CONFLICT ${conflict};`);
  console.log("BEGIN;");
  insert("venues", "id, name", [venue.id, venue.name], "DO NOTHING");
  insert("memberships", "venue_id, user_id, role", [venue.id, member.actor, member.role], "DO NOTHING");
  for (const band of bands) insert("bands", "venue_id, id, name", [venue.id, band.id, band.name], "(venue_id, id) DO UPDATE SET name = excluded.name");
  for (const person of musicians) {
    insert("musicians", "venue_id, id, display_name, instrument, note", [venue.id, person.id, person.name, person.instrument, person.note],
      "(venue_id, id) DO UPDATE SET display_name = excluded.display_name, instrument = excluded.instrument, note = excluded.note");
    for (const band of person.bandIds) insert("band_members", "venue_id, band_id, musician_id", [venue.id, band, person.id], "DO NOTHING");
  }
  console.log("COMMIT;");
} else if (mode !== "--sql") console.log("This backup opens with your keys:", counts);
else {
  const backup = JSON.parse(text);
  console.log("BEGIN;");
  // The workspace comes first: payout records refer to it, and in a new database it does not exist yet.
  console.log(`INSERT INTO stagebook_workspace.state (venue_id, revision, initialized, envelope) VALUES (${quote(backup.venue)}, ${Number(backup.revision)}, ${Boolean(backup.initialized)}, ${quote(JSON.stringify(backup.envelope))}::jsonb) ON CONFLICT (venue_id) DO UPDATE SET revision = excluded.revision, initialized = excluded.initialized, envelope = excluded.envelope, updated_at = now();`);
  for (const row of backup.payouts)
    console.log(`INSERT INTO stagebook_workspace.payouts (venue_id, reference, musician_id, envelope) VALUES (${quote(backup.venue)}, ${quote(row.reference)}, ${quote(row.musician_id)}, ${quote(JSON.stringify(row.envelope))}::jsonb) ON CONFLICT (venue_id, reference) DO UPDATE SET musician_id = excluded.musician_id, envelope = excluded.envelope;`);
  console.log("COMMIT;");
}
