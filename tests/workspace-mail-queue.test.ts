import assert from "node:assert/strict";
import test from "node:test";
import { CLOUD_EVENT_TYPE_V2BETA } from "@vercel/queue";

test("managed queue messages carry only signed wake-up metadata, and the health probe sends no email", async t => {
  const expires = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const settings = { VERCEL: "1", VERCEL_ENV: "production", STAGEBOOK_STORAGE: "postgres",
    VERCEL_OIDC_TOKEN: `e30.${expires}.fixture`, VERCEL_DEPLOYMENT_ID: "dpl_fixture", CRON_SECRET: "fictional-queue-signing-secret", NODE_ENV: "production" };
  for (const [name, value] of Object.entries(settings)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  const { consumeMailWake, publishMailWake } = await import("../lib/workspace-mail-queue.ts");
  let published = "";
  let acknowledged = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(new URL(String(input)).hostname, "fra1.vercel-queue.com");
    if (options?.method === "POST") {
      published = Buffer.from(options.body as Uint8Array).toString();
      assert.deepEqual(Object.keys(JSON.parse(published)), ["purpose", "until", "proof"]);
      assert.ok(!published.includes(settings.CRON_SECRET));
      return Response.json({ messageId: "fictional-queue-id" });
    }
    assert.equal(options?.method, "DELETE");
    acknowledged++;
    return new Response(null, { status: 204 });
  });
  const info = t.mock.method(console, "info", () => undefined);
  await publishMailWake("probe");
  const callback = (body: string) => consumeMailWake(new Request("https://example.test/fixture-worker", {
    method: "POST", body, headers: {
      "content-type": "application/json", "ce-type": CLOUD_EVENT_TYPE_V2BETA, "ce-vqsqueuename": "stagebook-mail",
      "ce-vqsconsumergroup": "fixture", "ce-vqsmessageid": "fictional-queue-id", "ce-vqsreceipthandle": "fictional-receipt",
    },
  }));
  assert.ok((await callback(published)).ok);
  assert.ok((await callback(published.replace('"probe"', '"drain"'))).ok);
  assert.equal(acknowledged, 2);
  assert.equal(info.mock.callCount(), 1);
});
