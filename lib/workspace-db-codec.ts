import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type SealedValue = { nonce: string; tag: string; data: string };
export const payoutKeys = ["cpr", "registration", "account", "iban", "mobilePayNumber"] as const;
export type PayoutDetails = Record<(typeof payoutKeys)[number], string>;
export type PayoutRow = {
  reference: string;
  musician_id: string;
  envelope: SealedValue;
};

export function workspaceEncryptionKeys() {
  const values = [process.env.STAGEBOOK_WORKSPACE_KEY, process.env.STAGEBOOK_PAYOUT_KEY];
  if (!values.every(value => /^[0-9a-f]{64}$/i.test(value ?? ""))) throw Error("Database encryption keys are incomplete.");
  const workspace = Buffer.from(values[0]!, "hex");
  const payout = Buffer.from(values[1]!, "hex");
  if (workspace.equals(payout)) throw Error("Use independent database encryption keys.");
  return { workspace, payout };
}

export function sealRecord(value: unknown, key: Buffer, context: readonly unknown[]): SealedValue {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(JSON.stringify(context)));
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

export function openRecord<T>(value: SealedValue, key: Buffer, context: readonly unknown[]): T {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(value.nonce, "base64"))
    .setAAD(Buffer.from(JSON.stringify(context))).setAuthTag(Buffer.from(value.tag, "base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, "base64")), decipher.final()]).toString("utf8")) as T;
}

export const stateContext = (venue: string, revision: number) => ["stagebook-state-v1", venue, revision];
export const payoutContext = (venue: string, reference: string, musicianId: string) => ["stagebook-payout-v1", venue, reference, musicianId];
