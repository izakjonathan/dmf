import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const script = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");

test("authorized workspace reads use a single committed range and unchanged reads only fetch the revision", () => {
  const state = { revision: 42, auth: { email: "venue@example.test" } };
  const ranges: string[] = [];
  const post = runInNewContext(script + "\n(event) => doPost(event)", {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "synthetic" }) },
    Sheets: {
      Spreadsheets: { Values: { get(_id: string, range: string, options: { valueRenderOption: string }) {
        assert.equal(options.valueRenderOption, "UNFORMATTED_VALUE");
        ranges.push(range);
        const values: (string | number)[][] = [[state.revision]];
        if (range.endsWith("!A:A")) {
          const encoded = Buffer.from(JSON.stringify(state)).toString("base64");
          values.push([encoded.slice(0, 20)], [encoded.slice(20)]);
        }
        return { values };
      } } },
    },
    Utilities: {
      computeHmacSha256Signature: () => [1],
      base64Decode: (encoded: string) => Buffer.from(encoded, "base64"),
      newBlob: (decoded: Buffer) => ({ getDataAsString: () => decoded.toString() }),
    },
    ContentService: {
      createTextOutput: (output: string) => ({ setMimeType: () => output }),
      MimeType: { JSON: "application/json" },
    },
    LockService: { getScriptLock: () => assert.fail("Snapshot reads must bypass the writer lock") },
    console: { warn() {}, error: assert.fail },
  });
  const request = (action: string, data = {}, signature = "01") => JSON.parse(post({
    postData: { contents: JSON.stringify({ signature, body: JSON.stringify({ action, timestamp: Date.now(), ...data }) }) },
  }));
  assert.deepEqual(request("read", {}, "bad"), { ok: false });
  assert.deepEqual(request("read"), { ok: true, state });
  assert.deepEqual(request("read", { ifRevision: 42 }), { ok: true, unchanged: true });
  assert.deepEqual(request("read", { ifRevision: 41 }), { ok: true, state });
  assert.deepEqual(request("metadata"), { ok: true, initialized: true });
  assert.deepEqual(ranges, [
    "'_Stagebook'!A:A", "'_Stagebook'!A1", "'_Stagebook'!A1", "'_Stagebook'!A:A", "'_Stagebook'!A:A",
  ]);
});

test("the combined contract read returns the contract only after writing its audit entry", () => {
  const contract = { id: "synthetic-contract", bookingId: "12345678-0000-4000-8000-0123456789ab" };
  let auditFailed = false;
  let audits = 0;
  let lockHeld = false;
  const post = runInNewContext(script + `
    readStoredState = () => state;
    auditAppend = (_book, rows) => rows[0];
    (event) => doPost(event);
  `, {
    state: { auth: {}, contracts: [contract] },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "synthetic" }) },
    LockService: { getScriptLock: () => ({
      tryLock: () => { lockHeld = true; return true; },
      hasLock: () => lockHeld,
      releaseLock: () => { lockHeld = false; },
    }) },
    SpreadsheetApp: { openById: () => ({ getId: () => "synthetic" }) },
    Sheets: { Spreadsheets: { batchUpdate({ requests }: { requests: string[][] }) {
      assert.equal(lockHeld, true);
      assert.deepEqual(Array.from(requests[0].slice(1)), ["Full record viewed", "admin", contract.bookingId, ""]);
      if (auditFailed) throw Error("Synthetic audit failure");
      audits++;
    } } },
    Utilities: { computeHmacSha256Signature: () => [1] },
    ContentService: {
      createTextOutput: (output: string) => ({ setMimeType: () => output }),
      MimeType: { JSON: "application/json" },
    },
    console: { error() {} },
  });
  const request = (id: string) => JSON.parse(post({
    postData: { contents: JSON.stringify({
      signature: "01",
      body: JSON.stringify({ action: "contractView", timestamp: Date.now(), id }),
    }) },
  }));
  assert.deepEqual(request("missing"), { ok: true, contract: null });
  assert.equal(audits, 0);
  assert.deepEqual(request(contract.id), { ok: true, contract });
  assert.equal(audits, 1);
  auditFailed = true;
  assert.deepEqual(request(contract.id), { ok: false, error: "CONTRACT_VIEW_FAILED" });
  assert.equal(audits, 1);
  assert.equal(lockHeld, false);
});
