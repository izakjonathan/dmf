import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { seedWorkspace } from "./demo-store";
import type { Workspace } from "./model";

const pathname = "stagebook-public-test/workspace-v1.json";
const blobOptions = { access: "private" as const };

async function readTestWorkspace() {
  const entry = await get(pathname, { ...blobOptions, useCache: false, abortSignal: AbortSignal.timeout(6000) });
  if (!entry) return null;
  if (entry.statusCode !== 200 || !entry.blob.etag) throw Error("Missing test workspace revision.");
  return { state: await new Response(entry.stream).json() as Workspace, etag: entry.blob.etag };
}

async function putTestWorkspace(state: Workspace, etag?: string) {
  return put(pathname, JSON.stringify(state), {
    ...blobOptions, addRandomSuffix: false, contentType: "application/json",
    ...(etag ? { ifMatch: etag } : { allowOverwrite: false }),
    abortSignal: AbortSignal.timeout(6000),
  });
}

async function loadTestWorkspace() {
  const saved = await readTestWorkspace();
  if (saved) return saved;
  const state = seedWorkspace();
  try {
    const initialized = await putTestWorkspace(state);
    return { state, etag: initialized.etag };
  } catch (error) {
    const concurrent = await readTestWorkspace();
    if (!concurrent) throw error;
    return concurrent;
  }
}

export async function runPublicTestOperation<T>(run: (store: { state: Workspace }) => T) {
  const saved = await loadTestWorkspace();
  const revision = saved.state.revision;
  const result = run(saved);
  if (saved.state.revision !== revision) {
    try {
      await putTestWorkspace(saved.state, saved.etag);
    } catch (error) {
      if (error instanceof BlobPreconditionFailedError) return { error: "CONFLICT" as const };
      throw error;
    }
  }
  return result;
}
