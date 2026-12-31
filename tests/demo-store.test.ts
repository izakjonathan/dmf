import assert from "node:assert/strict";
import test from "node:test";
import { demoEnabled, demoOperation, publicTestEnabled } from "../lib/demo-store.ts";
import { hasContractPdf } from "../lib/contract-document.ts";
import { today } from "../lib/basics.ts";

test("sign-in-free mode is isolated from the file store and production", (t) => {
  const blockedSettings = ["BLOB_READ_WRITE_TOKEN", "VERCEL_ENV"];
  for (const key of ["STAGEBOOK_DEMO", "STAGEBOOK_PUBLIC_TEST", ...blockedSettings]) {
    const value = process.env[key];
    t.after(() => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    });
    delete process.env[key];
  }
  assert.equal(demoEnabled(), false);
  process.env.STAGEBOOK_DEMO = "1";
  assert.equal(demoEnabled(), true);
  for (const key of blockedSettings) {
    process.env[key] = key === "VERCEL_ENV" ? "production" : "configured";
    assert.equal(demoEnabled(), false, key);
    delete process.env[key];
  }
  process.env.VERCEL_ENV = "production";
  process.env.STAGEBOOK_PUBLIC_TEST = "1";
  assert.equal(publicTestEnabled(), true);
  assert.equal(demoEnabled(), true);
});

test("the test workspace saves bookings once and simulates mail locally", () => {
  const booking = {
    requestId: crypto.randomUUID(), date: today(), act: "Synthetic rehearsal",
    contactName: "Test Contact", contactEmail: "contact@example.test", booker: "Test",
    fee: 10000, ticketPrice: 0,
  };
  const run = (action: string, data = {}) => demoOperation(action, data, (id) => "https://stagebook.example.test/b/" + id);
  run("createBooking", { booking });
  const retry = run("createBooking", { booking });
  assert.ok("state" in retry && retry.state);
  assert.equal(retry.state.bookings?.filter(({ id }) => id === booking.requestId).length, 1);
  assert.equal(retry.state.bookingMail?.find((mail) => mail.bookingId === booking.requestId)?.status, "pending");
  const sent = run("bookingMail");
  assert.ok("state" in sent && sent.state);
  assert.equal(sent.state.bookingMail?.find((mail) => mail.bookingId === booking.requestId)?.status, "sent");
  const again = run("bookingMail");
  assert.ok("delivery" in again);
  assert.equal(again.delivery.sent, 0);
});

test("two servers make the same sample, so a page opened on one still finds its bank details on the other", () => {
  const runtime = globalThis as { stagebookDemo?: unknown };
  const before = runtime.stagebookDemo;
  const fresh = () => {
    delete runtime.stagebookDemo;
    const result = demoOperation("read", {}, String);
    assert.ok("state" in result && result.state);
    return result.state.bookings!;
  };
  const first = fresh(), second = fresh();
  assert.deepEqual(first.map(({ id, members }) => [id, members.map((member) => member.id)]), second.map(({ id, members }) => [id, members.map((member) => member.id)]));
  assert.equal(new Set(first.map(({ id }) => id)).size, first.length);
  const shownContracts = demoOperation("read", {}, String);
  assert.ok("state" in shownContracts && shownContracts.state?.contracts?.length);
  assert.ok(shownContracts.state.contracts.every(({ offer }) => hasContractPdf(offer)), "sample contracts are on the venue's own terms");
  const toPay = first.find(({ act, members }) => act === "Copper Street" && members.some((member) => !member.paymentId))!;
  const shown = demoOperation("sensitiveView", { bookingId: toPay.id, memberId: toPay.members[0].id, mode: "reveal" }, String);
  assert.ok("records" in shown && shown.records?.[0]?.account);
  runtime.stagebookDemo = before;
});

test("hosted testing uses a private, version-checked object outside the live workspace", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const ts = (await import("typescript")).default;
  const source = ts.transpileModule(readFileSync(new URL("../lib/public-test-store.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  class BlobPreconditionFailedError extends Error {}
  let saved: { data: string; tag: string } | undefined;
  let writes = 0;
  let conflict = false;
  const exports: Record<string, (...args: any[]) => any> = {};
  runInNewContext(source, {
    exports, Response, AbortSignal,
    require: (name: string) => name === "./demo-store" ? { seedWorkspace: () => ({ revision: 0 }) } : {
      BlobPreconditionFailedError,
      async get(path: string, options: { access: string; useCache: boolean }) {
        assert.equal(path, "stagebook-public-test/workspace-v1.json");
        assert.equal(options.access, "private");
        assert.equal(options.useCache, false);
        return saved && { statusCode: 200, blob: { etag: saved.tag }, stream: saved.data };
      },
      async put(path: string, data: string, options: { access: string; ifMatch?: string; allowOverwrite?: boolean }) {
        assert.equal(path, "stagebook-public-test/workspace-v1.json");
        assert.equal(options.access, "private");
        if (conflict || (saved ? options.ifMatch !== saved.tag : options.allowOverwrite !== false))
          throw new BlobPreconditionFailedError();
        saved = { data, tag: String(++writes) };
        return { etag: saved.tag };
      },
    },
  });
  const read = ({ state }: { state: { revision: number } }) => state.revision;
  const update = ({ state }: { state: { revision: number } }) => ++state.revision;
  assert.equal(await exports.runPublicTestOperation(read), 0);
  assert.equal(await exports.runPublicTestOperation(update), 1);
  assert.equal(await exports.runPublicTestOperation(read), 1);
  assert.equal(writes, 2);
  conflict = true;
  assert.equal((await exports.runPublicTestOperation(update)).error, "CONFLICT");
  assert.equal(await exports.runPublicTestOperation(read), 1);
});
