import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// `kid` names the key that sealed a record, so a retired key can stay available for
// reading while every new write uses the current one. Records written before key
// versioning have no `kid` and are tried against every configured key.
export type SealedValue = { nonce: string; tag: string; data: string; kid?: string };
export const keyId = (key: Buffer) => createHash("sha256").update(key).digest("hex").slice(0, 8);
export const payoutKeys = ["cpr", "registration", "account", "iban", "mobilePayNumber"] as const;
export type PayoutDetails = Record<(typeof payoutKeys)[number], string>;
export type PayoutRow = {
  reference: string;
  musician_id: string;
  envelope: SealedValue;
};

function keyRing(current: string | undefined, previous: string | undefined) {
  const retired = (previous ?? "").split(",").map(value => value.trim()).filter(Boolean);
  if (![current, ...retired].every(value => /^[0-9a-f]{64}$/i.test(value ?? ""))) throw Error("Database encryption keys are incomplete.");
  return [current!, ...retired].map(value => Buffer.from(value, "hex"));
}

// STAGEBOOK_*_KEY seals every new record. To rotate, move the old value into
// STAGEBOOK_*_KEY_PREVIOUS (comma separated) and set a new STAGEBOOK_*_KEY. The
// workspace is re-sealed with the new key on its next save. Keep a previous key
// until no stored payout record was sealed with it.
export function workspaceEncryptionKeys() {
  const workspaceRing = keyRing(process.env.STAGEBOOK_WORKSPACE_KEY, process.env.STAGEBOOK_WORKSPACE_KEY_PREVIOUS);
  const payoutRing = keyRing(process.env.STAGEBOOK_PAYOUT_KEY, process.env.STAGEBOOK_PAYOUT_KEY_PREVIOUS);
  const workspace = workspaceRing[0];
  const payout = payoutRing[0];
  const ids = [...workspaceRing, ...payoutRing].map(keyId);
  if (new Set(ids).size !== ids.length) throw Error("Use independent database encryption keys.");
  return { workspace, payout, workspaceRing, payoutRing };
}

export function sealRecord(value: unknown, key: Buffer, context: readonly unknown[]): SealedValue {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(JSON.stringify(context)));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64"), kid: keyId(key) };
}

export function openRecord<T>(value: SealedValue, key: Buffer | readonly Buffer[], context: readonly unknown[]): T {
  const ring = Buffer.isBuffer(key) ? [key] : [...key];
  const named = value.kid ? ring.filter(candidate => keyId(candidate) === value.kid) : [];
  let failure: unknown = new Error("No encryption key is available for this record.");
  for (const candidate of named.length ? named : ring) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", candidate, Buffer.from(value.nonce, "base64"))
        .setAAD(Buffer.from(JSON.stringify(context))).setAuthTag(Buffer.from(value.tag, "base64"));
      return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, "base64")), decipher.final()]).toString("utf8")) as T;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export const stateContext = (venue: string, revision: number) => ["stagebook-state-v1", venue, revision];
export const payoutContext = (venue: string, reference: string, musicianId: string) => ["stagebook-payout-v1", venue, reference, musicianId];
export const directoryContext = (venue: string, takenAt: string) => ["stagebook-directory-v1", venue, takenAt];
