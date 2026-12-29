import assert from "node:assert/strict";
import test from "node:test";
import { sampleRecipient } from "../lib/demo-store.ts";

test("only a made-up address on a sample show is left without email", () => {
  const sample = "00000000-0000-4000-9000-000000000001", real = crypto.randomUUID();
  assert.ok(sampleRecipient(sample, "contact@example.test") && sampleRecipient(sample, "musician1@example.com"));
  assert.ok(!sampleRecipient(sample, "someone@myexample.com") && !sampleRecipient(sample, "band@icloud.com"));
  assert.equal(sampleRecipient(real, "contact@example.test"), false);
});
