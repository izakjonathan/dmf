import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { productionStagebookOrigin, stagebookEnvironment, stagebookRequestPrefix } from "../lib/stagebook-environment.ts";

const source = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");
const env = { STAGEBOOK_ENVIRONMENT: "staging", STAGEBOOK_APP_ORIGIN: "https://stage.example.test" };
const origin = env.STAGEBOOK_APP_ORIGIN;
const secret = "synthetic-cross-environment-secret";
const base = {
  ...env,
  SPREADSHEET_ID: "isolated-book",
  STAGEBOOK_STAGING_WORKBOOK_ID: "isolated-book",
  STAGEBOOK_STAGING_MAIL_TO: "test+one@example.test",
  API_SECRET: secret,
};
const properties = (data: Record<string, string>) => ({
  getProperty: (key: string) => data[key] ?? null,
});
const hmac = (body: string) => createHmac("sha256", secret).update(body).digest("hex");

test("production compatibility and preview fail-closed behavior", () => {
  assert.equal(stagebookEnvironment({}).origin, productionStagebookOrigin);
  assert.equal(stagebookRequestPrefix("workbook", {}), "");
  assert.equal(stagebookRequestPrefix("sheet-approval", {}), "stagebook-sheet-approval:");
  assert.throws(() => stagebookEnvironment({ VERCEL_ENV: "preview" }), /staging origin/);
  for (const invalid of ["", productionStagebookOrigin, "http://stage.example.test",
    origin + "/path", origin + "?q=1", "https://user@stage.example.test"]) {
    assert.throws(() => stagebookEnvironment({ ...env, STAGEBOOK_APP_ORIGIN: invalid }), /HTTPS staging/);
  }
  assert.equal(stagebookEnvironment({ ...env, VERCEL_ENV: "preview" }).origin, origin);
});

test("Apps Script refuses a mismatched workbook or copied payout settings", () => {
  const check = (entries: Record<string, string>, workbookId: string) =>
    runInNewContext(source + "\nstagebookScriptEnvironment(props,id)", {
      props: properties(entries), id: workbookId,
    });
  assert.equal(check(base, "isolated-book").origin, origin);
  assert.throws(() => check(base, "wrong-book"), /separate staging workbook/);
  assert.throws(() => check({ ...base, SENSITIVE_SPREADSHEET_ID: "copied" }, "isolated-book"), /synthetic data/);
  assert.throws(() => check({ ...base, STAGEBOOK_APP_ORIGIN: productionStagebookOrigin }, "isolated-book"), /HTTPS staging/);
});

test("a staged workbook request cannot pass a production adapter's signature check", () => {
  const body = JSON.stringify({ action: "read", timestamp: Date.now() });
  const result = (entries: Record<string,string>, signature: string) => {
    let locks = 0;
    const value = runInNewContext(source + "\nrespond = data => data; doPost(event)", {
      event: { postData: { contents: JSON.stringify({ body, signature }) } },
      PropertiesService: { getScriptProperties: () => properties(entries) },
      Utilities: { computeHmacSha256Signature: (input: string) => Array.from(Buffer.from(hmac(input), "hex")) },
      LockService: { getScriptLock: () => { locks++; return { tryLock: () => false, hasLock: () => false }; } },
      console: { warn() {}, error() {} },
    });
    return { locks, error: value.error };
  };
  const signedProduction = hmac(body);
  const signedStaging = hmac(stagebookRequestPrefix("workbook", env) + body);
  assert.deepEqual(result({ API_SECRET: secret }, signedStaging), { locks: 0, error: undefined });
  assert.deepEqual(result(base, signedProduction), { locks: 0, error: undefined });
  assert.deepEqual(result(base, signedStaging), { locks: 1, error: "BUSY" });
  assert.deepEqual(result({ API_SECRET: secret }, signedProduction), { locks: 1, error: "BUSY" });
});

test("the staged payment callback targets only staging and signs that origin", () => {
  let calls = 0;
  runInNewContext(source + '\nrequestSheetApproval({ action: "recordPayment" }, props)', {
    props: properties(base),
    Utilities: { computeHmacSha256Signature: (input: string) => Array.from(Buffer.from(hmac(input), "hex")) },
    UrlFetchApp: { fetch: (url: string, opts: { payload: string; followRedirects: boolean; headers: Record<string,string> }) => {
      calls++;
      assert.equal(url, origin + "/api/sheet-approval");
      assert.equal(opts.followRedirects, false);
      assert.equal(opts.headers["X-Stagebook-Signature"], hmac(stagebookRequestPrefix("sheet-approval", env) + opts.payload));
      assert.notEqual(opts.headers["X-Stagebook-Signature"], hmac(stagebookRequestPrefix("sheet-approval", {}) + opts.payload));
      return { getContentText: () => "{}", getResponseCode: () => 200 };
    } },
  });
  assert.equal(calls, 1);
});

test("staging mail blocks unknown recipients, mixed addresses and production links without sending", () => {
  const allowed = "test+one@example.test";
  const stageLink = origin + "/b/fictional";
  const mail = [[allowed, stageLink], ["other@example.test", stageLink],
    [allowed + ",other@example.test", stageLink], [allowed, productionStagebookOrigin + "/b/fictional"]]
    .map(([to, body], i) => ({ id: "mail-" + i, bookingId: "booking", to, body,
      status: "pending", kind: "verification", createdAt: new Date().toISOString() }));
  let sends = 0;
  const result = runInNewContext(source + "\nwriteBookingState = () => {}; processBookingMail(book,state,props)", {
    book: { getId: () => "isolated-book" }, props: {
      ...properties(base), setProperty() {}, deleteProperty() {},
    },
    state: { venue: { email: "outside@example.test" }, bookings: [{ id: "booking" }], bookingMail: mail },
    Utilities: { formatDate: () => "2026-02-01" },
    MailApp: { getRemainingDailyQuota: () => 10, sendEmail: (message: { to: string; replyTo?: string }) => {
      sends++;
      assert.equal(message.to, allowed);
      assert.equal(message.replyTo, undefined);
    } },
  });
  assert.equal(sends, 1);
  assert.equal(result.delivery.failed, 3);
  assert.equal(result.state.bookingMail[1].error, "MAIL_STAGING_BLOCKED");
  assert.equal(result.state.bookingMail[3].error, "MAIL_STAGING_BLOCKED");
  const noAllowlist = { ...base, STAGEBOOK_STAGING_MAIL_TO: "" };
  assert.equal(runInNewContext(source + "\nstagebookMailAllowed(stagebookScriptEnvironment(props), props, to, body)",
    { props: properties(noAllowlist), to: allowed, body: stageLink }), false);
});
