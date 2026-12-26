import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { qrCode } from "../lib/qr-code.ts";

// These codes were read back correctly by a separate reader (Apple's) when they were made. A change here needs that check again.
const known: [length: number, size: number, print: string][] = [
  [25, 25, "ff19b8960d754e1e"],
  [95, 41, "9f49fe8a4677052a"],
  [170, 53, "8743d7b91ed462a8"],
  [213, 57, "2f8d27f3d0d40bde"],
];
const address = (length: number) => ("https://example.test/b/" + "0123456789abcdef".repeat(14)).slice(0, length);

test("addresses of every length give the codes that a reader has checked", () => {
  for (const [length, size, print] of known) {
    const rows = qrCode(address(length));
    assert.equal(rows.length, size);
    assert.ok(rows.every((row) => row.length === size && row.every((dark) => typeof dark === "boolean")));
    assert.equal(createHash("sha256").update(rows.map((row) => row.map(Number).join("")).join("\n")).digest("hex").slice(0, 16), print);
  }
  assert.throws(() => qrCode(address(213) + "0"), /too long/);
});
