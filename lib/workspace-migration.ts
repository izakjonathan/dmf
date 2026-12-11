import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Workspace } from "./model.ts";

const payoutFields = ["cpr", "registration", "account", "iban", "mobilePayNumber"] as const;
type PayoutFields = Record<(typeof payoutFields)[number], string>;
type PayoutRecord = { reference: string; musicianId: string; details: PayoutFields };
type Archive = {
  auditRows: unknown[][];
  reportTemplates: { filename: string; bytesBase64: string }[];
};
type MigrationSource = {
  workspace: Workspace;
  payoutRecords: PayoutRecord[];
  archive: Archive;
};
type MigrationKeys = { workspace: Buffer; payout: Buffer };
type Envelope = { nonce: string; tag: string; data: string };
type Section = "workspace" | "payout" | "archive";
export type MigrationBaseline = {
  venueId: string;
  revision: number;
  formatVersion: 1;
  workspace: Envelope;
  payout: Envelope;
  archive: Envelope;
};

function ensureKeys(keys: MigrationKeys) {
  if (keys.workspace.length !== 32 || keys.payout.length !== 32 || keys.workspace.equals(keys.payout))
    throw new Error("Use separate 256-bit keys for workspace and payout data.");
}

function metadata({ venueId, revision, formatVersion }: Pick<MigrationBaseline, "venueId" | "revision" | "formatVersion">) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(venueId) ||
      !Number.isSafeInteger(revision) || revision < 0 || formatVersion !== 1)
    throw new Error("Invalid migration baseline.");
  return [formatVersion, venueId, revision];
}

function seal(value: unknown, key: Buffer, context: Buffer): Envelope {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(context);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return { nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
}

function open(value: Envelope, key: Buffer, context: Buffer) {
  const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(value.nonce, "base64"))
    .setAAD(context)
    .setAuthTag(Buffer.from(value.tag, "base64"));
  return JSON.parse(Buffer.concat([cipher.update(Buffer.from(value.data, "base64")), cipher.final()]).toString("utf8"));
}

function containsPayoutFields(details?: Partial<PayoutFields>) {
  return payoutFields.some((field) => Boolean(details?.[field]));
}

function verifySource({ workspace, payoutRecords, archive }: MigrationSource) {
  if (!workspace.venue || !Array.isArray(workspace.musicians) || !Array.isArray(workspace.payments) ||
      !Array.isArray(workspace.invites) || !Array.isArray(payoutRecords) ||
      !Array.isArray(archive.auditRows) || !Array.isArray(archive.reportTemplates))
    throw new Error("Incomplete workspace, payout or reporting archive.");

  for (const template of archive.reportTemplates) {
    if (!template || typeof template.filename !== "string" || !template.filename ||
        typeof template.bytesBase64 !== "string" || template.bytesBase64.length === 0 ||
        Buffer.from(template.bytesBase64, "base64").toString("base64") !== template.bytesBase64)
      throw new Error("A report template is missing its original file bytes.");
  }
  const records = new Map<string, PayoutRecord>();
  for (const record of payoutRecords) {
    if (!record.reference || !record.musicianId || records.has(record.reference) ||
        Object.keys(record.details).length !== payoutFields.length ||
        payoutFields.some((field) => typeof record.details[field] !== "string"))
      throw new Error("Invalid or duplicate payout record.");
    records.set(record.reference, record);
  }
  const payoutHolders = [
    ...workspace.musicians.map((musician) => ({ id: musician.id, ref: musician.sensitiveRef, details: musician })),
    ...(workspace.bookings ?? []).flatMap((booking) => booking.members.map((member) => ({
      id: member.musicianId, ref: member.sensitiveRef, details: member.payout,
    }))),
  ];
  for (const { id, ref, details } of payoutHolders) {
    if (containsPayoutFields(details))
      throw new Error("Separate legacy payout fields before importing.");
    if (ref && records.get(ref)?.musicianId !== id)
      throw new Error("A payout reference is missing or belongs to a different musician.");
  }
}

export function sealMigrationBaseline(venueId: string, source: MigrationSource, keys: MigrationKeys): MigrationBaseline {
  ensureKeys(keys);
  verifySource(source);
  const baseline = { venueId, revision: source.workspace.revision, formatVersion: 1 as const };
  const id = metadata(baseline);
  const context = (section: Section) => Buffer.from(JSON.stringify([...id, section]));
  return {
    ...baseline,
    workspace: seal(source.workspace, keys.workspace, context("workspace")),
    payout: seal(source.payoutRecords, keys.payout, context("payout")),
    archive: seal(source.archive, keys.workspace, context("archive")),
  };
}

export function openMigrationBaseline(baseline: MigrationBaseline, keys: MigrationKeys): MigrationSource {
  ensureKeys(keys);
  const id = metadata(baseline);
  const context = (section: Section) => Buffer.from(JSON.stringify([...id, section]));
  const source: MigrationSource = {
    workspace: open(baseline.workspace, keys.workspace, context("workspace")),
    payoutRecords: open(baseline.payout, keys.payout, context("payout")),
    archive: open(baseline.archive, keys.workspace, context("archive")),
  };
  if (source.workspace.revision !== baseline.revision) throw new Error("Workspace revision did not match.");
  verifySource(source);
  return source;
}
