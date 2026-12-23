import { createHash } from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import type { Workspace } from "./model.ts";
import { directoryContext, openRecord, payoutContext, sealRecord, stateContext, workspaceEncryptionKeys, type PayoutDetails, type SealedValue } from "./workspace-db-codec.ts";
import { workspaceDatabase } from "./workspace-db-http.ts";

/**
 * A daily copy of the workspace in the private file store, outside the database. Records are copied as they are
 * stored, still sealed, so a copy is useless without STAGEBOOK_WORKSPACE_KEY and STAGEBOOK_PAYOUT_KEY.
 * The musician directory lives unsealed in a database of its own, so its copy is sealed here with the workspace key.
 * scripts/check-backup.mjs checks a copy; the owner has the restore steps.
 */
export type DirectoryCopy = {
  venue: { id: string; name: string };
  member: { actor: string; role: string };
  bands: { id: string; name: string }[];
  musicians: { id: string; name: string; instrument: string; note: string; bandIds: string[] }[];
};
export type WorkspaceBackup = {
  format: "stagebook-backup-v1";
  takenAt: string;
  venue: string;
  revision: number;
  initialized: boolean;
  envelope: SealedValue;
  payouts: { reference: string; musician_id: string; envelope: SealedValue }[];
  /** Copies from before 23 December 2026, and days when the directory could not be read, have none. */
  directory?: SealedValue;
};
const folder = "backups/";
const keepDays = 35;
const day = 86_400_000;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export const backupConfigured = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN) && process.env.STAGEBOOK_STORAGE === "postgres";

export const openDirectory = (backup: WorkspaceBackup) => backup.directory &&
  openRecord<DirectoryCopy>(backup.directory, workspaceEncryptionKeys().workspaceRing, directoryContext(backup.venue, backup.takenAt));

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
  const directory = openDirectory(backup);
  const bands = new Set(directory?.bands.map(band => band.id));
  if (directory?.musicians.some(person => person.bandIds.some(id => !bands.has(id)))) throw Error("The backup is missing bands from the directory.");
  return { directory: directory ? { bands: bands.size, musicians: directory.musicians.length } : null, takenAt: backup.takenAt, revision: backup.revision, bookings: state.bookings?.length ?? 0, musicians: state.musicians.length,
    contracts: state.contracts?.length ?? 0, payouts: backup.payouts.length };
}

export async function backupWorkspace(now = new Date(), directory?: DirectoryCopy | null) {
  const query = workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");
  // One statement, so the state and its payout records belong to the same moment.
  const [row] = await query(
    `SELECT json_build_object('venue', venue_id, 'revision', revision, 'initialized', initialized, 'envelope', envelope,
       'payouts', (SELECT coalesce(json_agg(json_build_object('reference', reference, 'musician_id', musician_id, 'envelope', envelope)), '[]'::json)
         FROM stagebook_workspace.payouts WHERE venue_id = stagebook_workspace.venue()))
     FROM stagebook_workspace.state WHERE venue_id = stagebook_workspace.venue()`);
  if (!row?.[0]) throw Error("The database workspace could not be read.");
  const backup: WorkspaceBackup = { format: "stagebook-backup-v1", takenAt: now.toISOString(), ...JSON.parse(row[0]) };
  if (directory) backup.directory = sealRecord(directory, workspaceEncryptionKeys().workspace, directoryContext(backup.venue, backup.takenAt));
  const text = JSON.stringify(backup);
  const counts = checkBackup(text);
  const name = folder + "stagebook-" + now.toISOString().slice(0, 10) + ".json";
  await put(name, text, { access: "private", contentType: "application/json", addRandomSuffix: false, allowOverwrite: true,
    abortSignal: AbortSignal.timeout(10_000) });
  const saved = await get(name, { access: "private", useCache: false, abortSignal: AbortSignal.timeout(10_000) });
  if (saved?.statusCode !== 200 || digest(await new Response(saved.stream).text()) !== digest(text))
    throw Error("The saved backup could not be read back.");
  const { blobs } = await list({ prefix: folder });
  const old = blobs.filter(item => {
    const taken = /stagebook-(\d{4}-\d{2}-\d{2})\.json$/.exec(item.pathname)?.[1];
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
