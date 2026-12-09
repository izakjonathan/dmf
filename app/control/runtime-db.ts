import "server-only";
import { controlDevelopment } from "./environment";
import { controlRole, type Directory, type DirectoryChange, type VenueMembership } from "./directory-model";
import { directoryQueries, directoryScope, directoryWriteQueries, membershipsQuery, type ControlQuery } from "./directory-queries";

type QueryResult = { rows?: string[][] };
function configuration() {
  if (!controlDevelopment()) throw new Error("Control runtime disabled");
  const connection = process.env.CONTROL_DATABASE_URL;
  if (!connection) throw new Error("Control runtime unavailable");
  const url = new URL(connection);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname.endsWith(".neon.tech") || url.port || decodeURIComponent(url.username) !== "stagebook_control_runtime") throw new Error("Invalid runtime configuration");
  return { connection, endpoint: "https://" + url.hostname + "/sql" };
}

export class DirectoryConflict extends Error {}

async function transaction(queries: ControlQuery[], readOnly = true): Promise<QueryResult[]> {
  const { connection, endpoint } = configuration();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "Neon-Connection-String": connection,
      "Neon-Raw-Text-Output": "true", "Neon-Array-Mode": "true",
      "Neon-Batch-Isolation-Level": "ReadCommitted", "Neon-Batch-Read-Only": String(readOnly),
    },
    body: JSON.stringify({ queries }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok) {
    // A selected band disappeared or doesn't belong to the current venue.
    if (!readOnly && result?.code === "23503") throw new DirectoryConflict("Check the selected band memberships.");
    if (!readOnly && result?.code === "23505") throw new DirectoryConflict("That record already exists. Refresh the directory.");
    throw new Error("Control transaction failed");
  }
  if (!Array.isArray(result.results) || result.results.length !== queries.length) throw new Error("Unexpected transaction response");
  return result.results;
}

export async function listMemberships(actor: string): Promise<VenueMembership[]> {
  const [, , result] = await transaction([...directoryScope(actor), membershipsQuery]);
  return (result.rows || []).flatMap(([id, name, role]) => controlRole(role) ? [{ id, name, role }] : []);
}

export async function readDirectory(actor: string, venue: string): Promise<Directory> {
  const [, , bands, musicians] = await transaction([...directoryScope(actor, venue), ...directoryQueries]);
  return {
    bands: (bands.rows || []).map(([id, name]) => ({ id, name })),
    musicians: (musicians.rows || []).map(([id, name, instrument, note, bandIds]) => ({ id, name, instrument, note, bandIds: JSON.parse(bandIds) })),
  };
}

export async function saveDirectoryEntry(actor: string, venue: string, change: DirectoryChange) {
  const [, , write] = await transaction([...directoryScope(actor, venue), ...directoryWriteQueries(venue, change)], false);
  if (!write.rows?.[0]?.[0]) throw new DirectoryConflict("The record could not be saved. Refresh the directory and try again.");
}

export async function verifyAnonymousDirectoryDenial(): Promise<boolean> {
  const [, , result] = await transaction([
    ...directoryScope(),
    { query: "SELECT current_user = 'control_directory' AND NOT EXISTS (SELECT 1 FROM stagebook_control.memberships) AND NOT EXISTS (SELECT 1 FROM stagebook_control.musicians) AND NOT EXISTS (SELECT 1 FROM stagebook_control.bands) AND NOT EXISTS (SELECT 1 FROM stagebook_control.band_members)", params: [] },
  ]);
  return ["t", "true"].includes(String(result.rows?.[0]?.[0]));
}
