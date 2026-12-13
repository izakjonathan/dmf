import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

type Rule = { source: string; headers: { key: string; value: string }[] };
const config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8")) as { headers?: Rule[] };

function header(name: string): string {
  const values = (config.headers ?? [])
    .filter((rule) => rule.source === "/(.*)")
    .flatMap((rule) => rule.headers)
    .filter((item) => item.key.toLowerCase() === name.toLowerCase());
  assert.equal(values.length, 1, `${name} must be set exactly once for every route`);
  return values[0].value;
}

test("the content security policy blocks framing, plugins and foreign origins", () => {
  const csp = header("Content-Security-Policy");
  const directives = new Map(csp.split(";").map((part) => part.trim().split(/\s+/)).filter((p) => p[0]).map(([name, ...values]) => [name, values]));
  assert.deepEqual(directives.get("default-src"), ["'self'"]);
  assert.deepEqual(directives.get("frame-ancestors"), ["'none'"]);
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.deepEqual(directives.get("base-uri"), ["'self'"]);
  assert.deepEqual(directives.get("form-action"), ["'self'"]);
  assert.deepEqual(directives.get("connect-src"), ["'self'"]);
  assert.ok(!csp.includes("unsafe-eval"), "unsafe-eval must stay out of the policy");
  assert.ok(!/https?:\/\/|\*/.test(csp), "no external origin or wildcard is allowed");
});

test("transport and isolation headers are set", () => {
  assert.match(header("Strict-Transport-Security"), /max-age=\d{8,}/);
  assert.equal(header("Cross-Origin-Opener-Policy"), "same-origin");
  assert.match(header("Permissions-Policy"), /camera=\(\)/);
});
