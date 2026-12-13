import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { openRecord, sealRecord, workspaceEncryptionKeys } from "../lib/workspace-db-codec.ts";
import { workspaceDatabase } from "../lib/workspace-db-http.ts";
import { archivedReportCsv, reportingArchive, reportingArchiveSummary, reportingContext } from "../lib/workspace-reporting.ts";
import { workbookReports } from "../lib/workbook-report-options.ts";

try {
  const [file, option, ...extra] = process.argv.slice(2);
  if (!file || (option && option !== "--check") || extra.length) throw Error("Invalid arguments.");
  const archive = reportingArchive.parse(JSON.parse(await readFile(file, "utf8")));
  const summary = reportingArchiveSummary(archive);
  for (const [report, { byYear }] of Object.entries(workbookReports)) {
    for (const year of byYear ? summary.years : [null]) archivedReportCsv(archive, report, year);
  }
  if (!option) {
    const keys = workspaceEncryptionKeys();
    const key = keys.payout;
    const query = workspaceDatabase(process.env.STAGEBOOK_SEED_DATABASE_URL, "seed");
    const [[venue] = []] = await query("SELECT stagebook_workspace.venue()");
    if (!venue) throw Error("The importer has no venue scope.");
    const context = reportingContext(venue);
    await query(
      "INSERT INTO stagebook_workspace.reporting_archive (venue_id, envelope) VALUES ($1, $2::jsonb) ON CONFLICT (venue_id) DO NOTHING",
      [venue, JSON.stringify(sealRecord(archive, key, context))],
    );
    const [[envelope] = []] = await query("SELECT envelope FROM stagebook_workspace.reporting_archive WHERE venue_id = $1", [venue]);
    if (!envelope || !isDeepStrictEqual(openRecord(JSON.parse(envelope), keys.payoutRing, context), archive))
      throw Error("The existing reporting archive differs from the intended snapshot.");
  }
  console.log(`Verified ${summary.honoraria} honorarium rows, ${summary.concerts} concert rows and all six report formats.`);
} catch {
  console.error("Reporting import stopped. Check source values, restricted seed connection, encryption keys and the installed reporting schema.");
  process.exitCode = 1;
}
