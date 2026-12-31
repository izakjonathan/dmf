import assert from "node:assert/strict";
import test from "node:test";
import type { BookingMail } from "../lib/bookings.ts";
import { venueConditionsVersion, venueTemplate } from "../lib/contract-conditions.ts";
import { today } from "../lib/basics.ts";
import { empty, type Workspace } from "../lib/model.ts";
import { openRecord, sealRecord, stateContext } from "../lib/workspace-db-codec.ts";
import { databaseMailSummary, dispatchDatabaseMail } from "../lib/workspace-db-mail.ts";

const address = "fictional-artist@example.test";
const key = "a".repeat(64);
const venue = "a187235e-7505-4bdd-9a7f-d52fb22e7b6e";

test("the outbox reports bursts, backs off explicit rejections, and never retries a send with an unknown outcome", async t => {
  const settings = {
    STAGEBOOK_WORKSPACE_KEY: key, STAGEBOOK_PAYOUT_KEY: "b".repeat(64),
    STAGEBOOK_WORKSPACE_DATABASE_URL: "postgresql://stagebook_workspace_runtime_fixture:fictional@stagebook-fixture.neon.tech/workspace",
    STAGEBOOK_MAIL_PROVIDER: "resend", STAGEBOOK_MAIL_API_KEY: "fictional-key", STAGEBOOK_MAIL_FROM: "fictional-venue@example.test",
    STAGEBOOK_MAIL_TEST_RECIPIENTS: address, VERCEL_ENV: "preview",
  };
  for (const [name, value] of Object.entries(settings)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-13T08:00:00Z") });
  const bookingId = crypto.randomUUID();
  let state = empty();
  state.bookings = [{ id: bookingId, act: "Fictional group", date: today(), dueOn: today(), expectedMembers: 1,
    contactEmail: address, fee: 100000, paymentType: "Cash", version: 1, members: [] }];
  function letter(id: string, kind: BookingMail["kind"] = "invitation"): BookingMail {
    return { id, kind, bookingId, to: address, subject: id, body: "Fictional email body", status: "pending", createdAt: new Date().toISOString() };
  }
  state.bookingMail = [letter("deferred"), letter("uncertain"), ...Array.from({ length: 19 }, (_, i) => letter(String(i))),
    letter("proof", "verification")];
  const delivered: string[] = [];
  const json = (rows: unknown[]) => Response.json({ rows });
  const encryption = Buffer.from(key, "hex");
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    if (String(input) === "https://api.resend.com/emails") {
      const { subject, to } = JSON.parse(String(options?.body));
      assert.deepEqual(to, [address]);
      delivered.push(subject);
      if (subject === "deferred" && delivered.filter(id => id === subject).length === 1)
        return new Response(null, { status: 429, headers: { "Retry-After": "75" } });
      if (subject === "uncertain") return new Response(null, { status: 503 });
      return new Response(null, { status: 200 });
    }
    assert.equal(String(input), "https://stagebook-fixture.neon.tech/sql");
    const { query, params } = JSON.parse(String(options?.body));
    if (query.startsWith("SELECT venue_id, revision")) return json([
      [venue, String(state.revision), JSON.stringify(sealRecord(state, encryption, stateContext(venue, state.revision)))],
    ]);
    if (query.startsWith("SELECT stagebook_workspace.commit_state")) {
      if (params[0] !== state.revision) return json([["false"]]);
      state = openRecord<Workspace>(JSON.parse(params[2]), encryption, stateContext(venue, state.revision + 1));
      return json([["true"]]);
    }
    assert.fail("Unexpected fictional database query");
  });

  const first = await dispatchDatabaseMail(bookingId);
  assert.deepEqual(first.delivery, { sent: 2, failed: 1, deferred: 1 });
  assert.deepEqual(delivered.slice(0, 3), ["proof", "deferred", "uncertain"]);
  assert.equal(first.morePending, true);
  assert.equal(first.resumeAfterSeconds, 0);
  const continuation = await dispatchDatabaseMail(undefined, { maxSteps: 24 });
  assert.equal(continuation.delivery.sent, 18);
  assert.equal(continuation.morePending, true);
  assert.equal(continuation.resumeAfterSeconds, 75);
  assert.deepEqual(databaseMailSummary(continuation.state), { ready: 0, deferred: 1, review: 1 });
  assert.equal((await dispatchDatabaseMail()).delivery.sent, 0);

  t.mock.timers.tick(75_000);
  // Two overlapping workers must agree on one claim before contacting the provider.
  await Promise.all([dispatchDatabaseMail(), dispatchDatabaseMail()]);
  assert.equal(delivered.filter(id => id === "deferred").length, 2);
  assert.equal(delivered.filter(id => id === "uncertain").length, 1);
  assert.equal(state.bookingMail?.find(mail => mail.id === "uncertain")?.status, "uncertain");
  assert.ok(state.bookingMail?.filter(mail => mail.status === "sent").every(mail => mail.body === ""));
  assert.equal((await dispatchDatabaseMail()).morePending, false);
});

test("a contract email carries the filled-in contract, and one that cannot be printed does not block the rest", async t => {
  const settings = {
    STAGEBOOK_WORKSPACE_KEY: key, STAGEBOOK_PAYOUT_KEY: "b".repeat(64),
    STAGEBOOK_WORKSPACE_DATABASE_URL: "postgresql://stagebook_workspace_runtime_fixture:fictional@stagebook-fixture.neon.tech/workspace",
    STAGEBOOK_MAIL_PROVIDER: "resend", STAGEBOOK_MAIL_API_KEY: "fictional-key", STAGEBOOK_MAIL_FROM: "fictional-venue@example.test",
    STAGEBOOK_MAIL_TEST_RECIPIENTS: address, VERCEL_ENV: "preview",
  };
  for (const [name, value] of Object.entries(settings)) {
    const prior = process.env[name];
    process.env[name] = value;
    t.after(() => { if (prior === undefined) delete process.env[name]; else process.env[name] = prior; });
  }
  let state = empty();
  const invite = (performanceDate: string): NonNullable<Workspace["invites"]>[number] => ({
    id: crypto.randomUUID(), hash: "fictional", expiresAt: "2099-01-01T00:00:00.000Z", paymentId: crypto.randomUUID(),
    performer: { name: "Fictional Artist", email: address, address: "Testvej 2, 2200 København N", phone: "", band: "", cvr: "", payee: "Individual" },
    offer: {
      performerEmail: address, performanceDate, bookingAct: "Fictional group", fee: 320000, payOn: "", returnBy: "2099-01-01",
      specialTerms: "", organizerSigner: "", template: venueTemplate, conditionsVersion: venueConditionsVersion,
      organizer: { name: "Test", legalName: "Test ApS", address: "Testvej 1, 2200 København N", cvr: "12345678", email: address, phone: "" },
    },
  });
  const broken = invite("not a date"), good = invite("2027-02-06");
  state.invites = [broken, good];
  state.bookingMail = [broken, good].map(entry => ({ id: "manual-contract:" + entry.id, kind: "contract" as const, bookingId: entry.paymentId!,
    to: address, subject: entry.id, body: "Fictional", status: "pending" as const, createdAt: new Date().toISOString() }));
  const sent: { subject: string; attachments?: { filename: string; content: string }[] }[] = [];
  const encryption = Buffer.from(key, "hex");
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
    if (String(input) === "https://api.resend.com/emails") {
      sent.push(JSON.parse(String(options?.body)));
      return new Response(null, { status: 200 });
    }
    const { query, params } = JSON.parse(String(options?.body));
    if (query.startsWith("SELECT venue_id, revision"))
      return Response.json({ rows: [[venue, String(state.revision), JSON.stringify(sealRecord(state, encryption, stateContext(venue, state.revision)))]] });
    state = openRecord<Workspace>(JSON.parse(params[2]), encryption, stateContext(venue, state.revision + 1));
    return Response.json({ rows: [["true"]] });
  });
  const { delivery } = await dispatchDatabaseMail();
  assert.deepEqual(delivery, { sent: 1, failed: 1, deferred: 0 });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, good.id);
  assert.equal(sent[0].attachments?.[0].filename, "Contract-Fictional-group-2027-02-06.pdf");
  assert.equal(Buffer.from(sent[0].attachments![0].content, "base64").subarray(0, 5).toString(), "%PDF-");
  assert.equal(state.bookingMail?.[0].status, "failed");
});
