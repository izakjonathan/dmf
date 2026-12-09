import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as neon from "@neondatabase/auth/server";
import ts from "typescript";

const source = readFileSync(new URL("../app/control/auth.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

test("Control resolves an immutable subject only from a current Neon session", async t => {
  const exports = {} as { controlActor: () => Promise<string | null> };
  const cookie = `${neon.NEON_AUTH_SESSION_COOKIE_NAME}=fictional-token`;
  let request = new Headers();
  let calls = 0;
  const user = { id: "fictional-subject", email: "account@example.test" };
  const session = { userId: user.id, expiresAt: new Date(Date.now() + 60_000).toISOString() };
  let payload: unknown = { user, session };
  t.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    calls++;
    const url = new URL(input);
    assert.equal(url.origin, "https://fictional.neonauth.neon.tech");
    assert.equal(url.pathname, "/auth/get-session");
    assert.equal(url.searchParams.get("disableCookieCache"), "true");
    assert.equal(new Headers(init?.headers).get("cookie"), cookie);
    return Response.json(payload, { headers: { "Set-Cookie": `${neon.NEON_AUTH_SESSION_COOKIE_NAME}=; Max-Age=0` } });
  });
  runInNewContext(code, { exports, URL, process: { env: {
    NEON_AUTH_BASE_URL: "https://fictional.neonauth.neon.tech/auth", NEON_AUTH_COOKIE_SECRET: "x".repeat(32),
  } }, require: (id: string) => {
    if (id === "@neondatabase/auth/server") return neon;
    if (id === "next/headers") return { headers: async () => request };
    if (id === "./environment") return { controlAvailable: () => true, controlDevelopment: () => true };
    if (id === "server-only" || id === "@neondatabase/auth/next/server") return {};
    throw Error(id);
  } });
  assert.equal(await exports.controlActor(), null);
  assert.equal(calls, 0);
  request = new Headers({ cookie: cookie + "; unrelated_cookie=fictional-other-app" });
  assert.equal(await exports.controlActor(), user.id);
  payload = { user, session: { ...session, expiresAt: new Date(0).toISOString() } };
  assert.equal(await exports.controlActor(), null);
  payload = { user, session: { ...session, userId: "another-subject" } };
  assert.equal(await exports.controlActor(), null);
  payload = null;
  assert.equal(await exports.controlActor(), null);
});
