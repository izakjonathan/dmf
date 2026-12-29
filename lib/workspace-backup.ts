import { createHash } from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import type { Workspace } from "./model.ts";
import { openRecord, payoutContext, stateContext, workspaceEncryptionKeys, type PayoutDetails, type SealedValue } from "./workspace-db-codec.ts";
import { workspaceDatabase } from "./workspace-db-http.ts";

/**
 * A daily copy of the workspace in the private file store, outside the database. Records are copied as they are
 * stored, still sealed, so a copy is useless without STAGEBOOK_WORKSPACE_KEY and STAGEBOOK_PAYOUT_KEY.
 * scripts/check-backup.mjs checks a copy; the owner has the restore steps.
 */
export type WorkspaceBackup = {
  format: "stagebook-backup-v1";
  takenAt: string;
  venue: string;
  revision: number;
  initialized: boolean;
  envelope: SealedValue;
  payouts: { reference: string; musician_id: string; envelope: SealedValue }[];
};
const folder = "backups/";
const keepDays = 35;
const day = 86_400_000;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export const backupConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN) && process.env.STAGEBOOK_STORAGE === "postgres";

/** Opens every record with the current keys, so a copy that could not be restored is never counted as a backup. */
export function checkBackup(text: string) {
  const backup = JSON.parse(text) as WorkspaceBackup;
  if (backup.format !== "stagebook-backup-v1") throw Error("This is not a Stagebook backup.");
  const keys = workspaceEncryptionKeys();
  const state = openRecord<Workspace>(backup.envelope, keys.workspaceRing, stateContext(backup.venue, backup.revision));
  if (state.revision !== backup.revision) throw Error("The backup revision did not match.");
  for (const row of backup.payouts)
    openRecord<PayoutDetails>(row.envelope, keys.payoutRing, payoutContext(backup.venue, row.reference, row.musician_id));
  const stored = new Set(backup.payouts.map(row => row.reference));
  const needed = [...state.musicians, ...(state.bookings ?? []).flatMap(booking => booking.members)].map(item => item.sensitiveRef);
  if (needed.some(reference => reference && !stored.has(reference))) throw Error("The backup is missing payout records.");
  return { takenAt: backup.takenAt, revision: backup.revision, bookings: state.bookings?.length ?? 0, musicians: state.musicians.length,
    contracts: state.contracts?.length ?? 0, payouts: backup.payouts.length };
}

/** `label` keeps a copy apart from the daily one, which would otherwise replace it the same day. */
export async function backupWorkspace(now = new Date(), label = "") {
  const query = workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");
  // One statement, so the state and its payout records belong to the same moment.
  const [row] = await query(
    `SELECT json_build_object('venue', venue_id, 'revision', revision, 'initialized', initialized, 'envelope', envelope,
       'payouts', (SELECT coalesce(json_agg(json_build_object('reference', reference, 'musician_id', musician_id, 'envelope', envelope)), '[]'::json)
         FROM stagebook_workspace.payouts WHERE venue_id = stagebook_workspace.venue()))
     FROM stagebook_workspace.state WHERE venue_id = stagebook_workspace.venue()`);
  if (!row?.[0]) throw Error("The database workspace could not be read.");
  const text = JSON.stringify({ format: "stagebook-backup-v1", takenAt: now.toISOString(), ...JSON.parse(row[0]) });
  const counts = checkBackup(text);
  const name = folder + "stagebook-" + now.toISOString().slice(0, 10) + (label && "-" + label) + ".json";
  await put(name, text, { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true,
    abortSignal: AbortSignal.timeout(10_000) });
  const saved = await get(name, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(10_000) });
  if (saved?.statusCode !== 200 || digest(await new Response(saved.stream).text()) !== digest(text))
    throw Error("The saved backup could not be read back.");
  const { blobs } = await list({ prefix: folder });
  const old = blobs.filter(item => {
    const taken = /stagebook-(\d{4}-\d{2}-\d{2})(?:-[a-z-]+)?\.json$/.exec(item.pathname)?.[1];
    return taken && Date.parse(taken) < now.getTime() - keepDays * day;
  });
  if (old.length) await del(old.map(item => item.url));
  return counts;
}

export async function lastBackup() {
  if (!backupConfigured()) return null;
  const { blobs } = await list({ prefix: folder, abortSignal: AbortSignal.timeout(5000) });
  const latest = blobs.map(item => item.uploadedAt.getTime()).sort((a, b) => b - a)[0];
  return { at: latest ? new Date(latest).toISOString() : null, copies: blobs.length };
}
