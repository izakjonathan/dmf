import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { keyId, openRecord, sealRecord, workspaceEncryptionKeys } from "../lib/workspace-db-codec.ts";

const hex = () => randomBytes(32).toString("hex");
const original = { ...process.env };
function configure(values: Record<string, string | undefined>) {
  for (const name of ["STAGEBOOK_WORKSPACE_KEY", "STAGEBOOK_PAYOUT_KEY", "STAGEBOOK_WORKSPACE_KEY_PREVIOUS", "STAGEBOOK_PAYOUT_KEY_PREVIOUS"])
    delete process.env[name];
  Object.assign(process.env, values);
}
test.afterEach(() => { process.env = { ...original }; });

test("sealed records name their key and open with it", () => {
  const key = randomBytes(32);
  const sealed = sealRecord({ a: 1 }, key, ["ctx"]);
  assert.equal(sealed.kid, keyId(key));
  assert.deepEqual(openRecord(sealed, key, ["ctx"]), { a: 1 });
  assert.throws(() => openRecord(sealed, key, ["other"]));
});

test("a rotated workspace key still opens older records and new records use the new key", () => {
  const oldKey = hex();
  configure({ STAGEBOOK_WORKSPACE_KEY: oldKey, STAGEBOOK_PAYOUT_KEY: hex() });
  const before = workspaceEncryptionKeys();
  const sealed = sealRecord({ revision: 7 }, before.workspace, ["state", 7]);
  const next = hex();
  configure({ STAGEBOOK_WORKSPACE_KEY: next, STAGEBOOK_WORKSPACE_KEY_PREVIOUS: oldKey, STAGEBOOK_PAYOUT_KEY: before.payout.toString("hex") });
  const after = workspaceEncryptionKeys();
  assert.deepEqual(openRecord(sealed, after.workspaceRing, ["state", 7]), { revision: 7 });
  assert.notEqual(sealRecord({}, after.workspace, []).kid, sealed.kid);
  assert.equal(sealRecord({}, after.workspace, []).kid, keyId(Buffer.from(next, "hex")));
  // Without the previous key the old record is unreadable.
  configure({ STAGEBOOK_WORKSPACE_KEY: next, STAGEBOOK_PAYOUT_KEY: before.payout.toString("hex") });
  assert.throws(() => openRecord(sealed, workspaceEncryptionKeys().workspaceRing, ["state", 7]));
});

test("records written before key ids existed still open", () => {
  const key = randomBytes(32);
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(JSON.stringify(["legacy"])));
  const data = Buffer.concat([cipher.update(JSON.stringify({ ok: true }), "utf8"), cipher.final()]);
  const legacy = { nonce: nonce.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") };
  assert.deepEqual(openRecord(legacy, [randomBytes(32), key], ["legacy"]), { ok: true });
});

test("duplicate or malformed keys are rejected", () => {
  const same = hex();
  configure({ STAGEBOOK_WORKSPACE_KEY: same, STAGEBOOK_PAYOUT_KEY: same });
  assert.throws(() => workspaceEncryptionKeys(), /independent/);
  configure({ STAGEBOOK_WORKSPACE_KEY: hex(), STAGEBOOK_PAYOUT_KEY: "short" });
  assert.throws(() => workspaceEncryptionKeys(), /incomplete/);
  configure({ STAGEBOOK_WORKSPACE_KEY: hex(), STAGEBOOK_PAYOUT_KEY: hex(), STAGEBOOK_WORKSPACE_KEY_PREVIOUS: "nothex" });
  assert.throws(() => workspaceEncryptionKeys(), /incomplete/);
});
