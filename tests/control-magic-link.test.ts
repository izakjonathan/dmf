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

test("Control requests a sign-in code and only redirects after the SDK accepts it", async () => {
  const exports = {} as {
    sendControlCode: (state: { email: string; message: string }, form: FormData) => Promise<{ email: string; message: string }>;
    confirmControlCode: (message: string, form: FormData) => Promise<string>;
  };
  const calls: unknown[] = [];
  let firstOrigin = "https://elsewhere.example.test";
  let signedIn = false;
  runInNewContext(compile("../app/control/actions.ts"), { exports, URL, require: (id: string) => {
    if (id === "next/headers") return { headers: async () => new Headers({ origin: firstOrigin }) };
    if (id === "next/navigation") return { redirect: (path: string) => { throw Error("redirect:" + path); } };
    if (id === "./environment") return { controlLinkOrigin: (origin: string) => origin === preview ? origin : null };
    if (id === "zod") return { z };
    if (id === "./auth") return { controlAuth: () => ({
      emailOtp: { sendVerificationOtp: async (data: unknown) => { calls.push(data); return {}; } },
      signIn: { emailOtp: async (data: unknown) => {
        calls.push(data);
        return signedIn ? { data: { user: { id: "fictional-user" } } } : { error: { status: 400 } };
      } },
    }) };
    throw Error(id);
  } });
  const form = new FormData();
  form.set("email", "account@example.test");
  const initial = { email: "", message: "" };
  assert.match((await exports.sendControlCode(initial, form)).message, /Control link/);
  assert.deepEqual(calls, []);
  firstOrigin = preview;
  assert.equal((await exports.sendControlCode(initial, form)).email, "account@example.test");
  assert.match(await exports.confirmControlCode("", form), /six-digit code/);
  form.set("otp", "000123");
  assert.match(await exports.confirmControlCode("", form), /incorrect or expired/);
  signedIn = true;
  await assert.rejects(exports.confirmControlCode("", form), /redirect:\/control/);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    { email: "account@example.test", type: "sign-in" },
    { email: "account@example.test", otp: "000123" },
    { email: "account@example.test", otp: "000123" },
  ]);
});
