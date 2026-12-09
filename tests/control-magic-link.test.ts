import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import * as neon from "@neondatabase/auth/server";
import { NextResponse } from "next/server.js";
import ts from "typescript";
import { z } from "zod";

const preview = "https://control-preview.example.test";
const callback = preview + "/control/auth/callback";
const compile = (path: string) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test("Control finishes an SDK link exchange without carrying the verifier into the workspace", async () => {
  const exports = {} as { GET: (request: Request) => Promise<Response> };
  let accepted = false;
  let enabled = true;
  runInNewContext(compile("../app/control/auth/callback/route.ts"), { exports, URL, Response, require: (id: string) => {
    if (id === "@neondatabase/auth/server") return neon;
    if (id === "next/server") return { NextResponse };
    if (id === "../../environment") return { controlProductionOrigin: () => null };
    if (id === "../../auth") return { controlAuth: () => enabled && ({ middleware: () => async () => new Response(null, {
      headers: accepted ? { "Set-Cookie": `${neon.NEON_AUTH_SESSION_COOKIE_NAME}=fictional-session; HttpOnly; Secure` } : {},
    }) }) };
    throw Error(id);
  } });
  const request = new Request(callback + "?neon_auth_session_verifier=fictional-verifier");
  let response = await exports.GET(request);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), preview + "/control?link=expired");
  assert.equal(response.headers.get("set-cookie"), null);
  accepted = true;
  response = await exports.GET(request);
  assert.equal(response.headers.get("location"), preview + "/control");
  assert.match(response.headers.get("set-cookie") || "", /HttpOnly; Secure/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  enabled = false;
  assert.equal((await exports.GET(request)).status, 404);
});

test("Control code entry survives navigation and accepts same-origin Safari form posts", async () => {
  const exports = {} as { POST: (request: Request) => Promise<Response> };
  const calls: unknown[] = [];
  const cookie = "__Secure-stagebook-control-code-email";
  let pending: string | undefined;
  let wasSent = false;
  let signedIn = false;
  runInNewContext(compile("../app/control/sign-in/route.ts"), { exports, URL, Response, require: (id: string) => {
    if (id === "next/headers") return { cookies: async () => ({
      get: (name: string) => name === cookie && pending ? { value: pending } : undefined,
      set: (_name: string, value: string) => { pending = value || undefined; },
    }) };
    if (id === "next/server") return { NextResponse };
    if (id === "../environment") return { controlLinkOrigin: (origin: string) => origin === preview ? origin : null };
    if (id === "../sign-in-state") return { controlCodeCookie: cookie, controlCodeEmail: z.string().email() };
    if (id === "zod") return { z };
    if (id === "../auth") return { controlFormAuth: async () => ({
      emailOtp: { sendVerificationOtp: async (data: unknown) => { calls.push(data); return wasSent ? {} : { error: { status: 500 } }; } },
      signIn: { emailOtp: async (data: unknown) => {
        calls.push(data);
        return signedIn ? { data: { user: { id: "fictional-user" } } } : { error: { status: 400 } };
      } },
    }) };
    throw Error(id);
  } });
  const action = (values: Record<string, string>, origin = "null", site = "same-origin") => exports.POST(new Request(
    preview + "/control/sign-in", { method: "POST", headers: { Host: new URL(preview).host, Origin: origin, "Sec-Fetch-Site": site }, body: new URLSearchParams(values) },
  ));
  const address = "account@example.test";
  assert.equal((await action({ intent: "send", email: address }, "null", "cross-site")).status, 403);
  assert.equal((await action({ intent: "send", email: address }, "https://elsewhere.example.test")).status, 403);
  assert.deepEqual(calls, []);
  assert.equal((await action({ intent: "verify", otp: "000123" })).headers.get("location"), preview + "/control?error=expired");
  assert.equal((await action({ intent: "send", email: address })).headers.get("location"), preview + "/control?error=unavailable");
  assert.equal(pending, undefined);
  wasSent = true;
  const requested = await action({ intent: "send", email: address });
  assert.equal(requested.status, 303);
  assert.equal(requested.headers.get("location"), preview + "/control?step=code");
  assert.equal(pending, address);
  assert.equal((await action({ intent: "verify", otp: "000123", email: "elsewhere@example.test" })).headers.get("location"), preview + "/control?step=code&error=invalid");
  assert.equal(pending, address);
  signedIn = true;
  assert.equal((await action({ intent: "verify", otp: "000123" })).headers.get("location"), preview + "/control");
  assert.equal(pending, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    { email: address, type: "sign-in" },
    { email: address, type: "sign-in" },
    { email: address, otp: "000123" },
    { email: address, otp: "000123" },
  ]);
});
