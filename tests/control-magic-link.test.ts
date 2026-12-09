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

test("Control requests a sign-in link on the same permitted preview", async () => {
  const exports = {} as { sendControlLink: (message: string, form: FormData) => Promise<string> };
  let origin = "https://other.example.test";
  const calls: unknown[] = [];
  let error: { status: number; code: string } | null = null;
  runInNewContext(compile("../app/control/actions.ts"), { exports, URL, process: { env: { VERCEL_BRANCH_URL: new URL(preview).hostname } }, require: (id: string) => {
    if (id === "next/headers") return { headers: async () => new Headers({ origin }) };
    if (id === "next/navigation") return {};
    if (id === "./environment") return { controlLinkOrigin: (origin: string) => origin === preview ? origin : null };
    if (id === "zod") return { z };
    if (id === "./auth") return { controlAuth: () => ({ signIn: { magicLink: async (data: unknown) => {
      calls.push(data);
      return { error };
    } } }) };
    throw Error(id);
  } });
  const form = new FormData();
  form.set("email", "account@example.test");
  assert.match(await exports.sendControlLink("", form), /Control link/);
  assert.deepEqual(calls, []);
  origin = preview;
  const success = await exports.sendControlLink("", form);
  assert.match(success, /same browser/);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { email: "account@example.test", callbackURL: callback, errorCallbackURL: callback });
  error = { status: 404, code: "USER_NOT_FOUND" };
  assert.equal(await exports.sendControlLink("", form), success);
});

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
