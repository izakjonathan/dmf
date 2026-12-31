import test from "node:test";
import assert from "node:assert/strict";
import { privacyNoticeVersion } from "../lib/privacy-notice.ts";
import { acknowledgePrivacy } from "../lib/privacy.ts";


test("privacy acknowledgement requires the submitted checkbox and records the active version", () => {
  assert.throws(() => acknowledgePrivacy(undefined));
  assert.throws(() => acknowledgePrivacy(true));
  assert.equal(acknowledgePrivacy("on").version, privacyNoticeVersion);
  assert.ok(
    Number.isFinite(Date.parse(acknowledgePrivacy("on").acknowledgedAt)),
  );
});

