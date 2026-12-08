import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as theme from "../lib/theme.ts";

test("admin publishing is isolated, validates requests, and updates the same stylesheet for every visitor", async () => {
  class RequestError extends Error {
    status: number;
    constructor(message: string, status = 400) { super(message); this.status = status; }
  }
  class BlobPreconditionFailedError extends Error {}
  const env: Record<string, string> = { BLOB_READ_WRITE_TOKEN: "synthetic-only", VERCEL_ENV: "production" };
  let signedIn = false;
  let blob: { data: string; tag: string } | null = null;
  let writes = 0, purges = 0;
  let competingWrite = false;
  const json = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  const deps: Record<string, unknown> = {
    "@vercel/blob": {
      BlobPreconditionFailedError,
      get: async (key: string, options: { access: string; useCache: boolean }) => {
        assert.match(key, /^stagebook-site-colors/);
        assert.equal(options.access, "private");
        assert.equal(options.useCache, false);
        return blob === null ? null : { statusCode: 200, stream: new Response(blob.data).body, blob: { etag: blob.tag } };
      },
      put: async (key: string, data: string, options: { access: string; ifMatch?: string; allowOverwrite?: boolean }) => {
        assert.match(key, /^stagebook-site-colors/);
        assert.equal(options.access, "private");
        if (competingWrite) {
          competingWrite = false;
          blob = { data: '{"canvas":"#28243b"}', tag: "other-editor" };
        }
        if (options.allowOverwrite === false ? blob !== null : options.ifMatch !== blob?.tag)
          throw new BlobPreconditionFailedError();
        blob = { data, tag: String(++writes) };
        return { etag: blob.tag };
      },
    },
    "next/cache": {
      revalidateTag: () => { purges++; },
      unstable_cache: (f: unknown) => f,
    },
    "@/lib/server": {
      admin() { if (!signedIn) throw new RequestError("Sign in", 401); },
      sameOrigin(req: Request) { if (req.headers.get("origin") !== "https://stagebook.test") throw new RequestError("Invalid origin", 403); },
      fail(e: RequestError) { return json({ error: e.message }, e.status); },
      json,
      RequestError,
    },
    "./theme": theme,
    "./demo-store": { publicTestEnabled: () => env.STAGEBOOK_PUBLIC_TEST === "1" },
    "@/lib/theme": theme,
  };
  function load(path: string) {
    const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports: Record<string, (...args: any[]) => any> = {};
    runInNewContext(source, {
      exports, require: (name: string) => deps[name],
      Response, AbortSignal, TextDecoder, process: { env },
    });
    return exports;
  }
  deps["@/lib/theme-store"] = load("../lib/theme-store.ts");
  const owner = load("../app/api/theme/route.ts");
  const visitor = load("../app/theme.css/route.ts");
  const put = (body: unknown, origin = "https://stagebook.test") => owner.PUT(new Request(
    "https://stagebook.test/api/theme", {
      method: "PUT",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json", Origin: origin },
    },
  ));
  const palette = { canvas: "#201830", accent: "#e0fb55" };
  assert.equal((await owner.GET()).status, 401);
  assert.equal((await put({ palette, revision: null })).status, 401);
  assert.equal(await (await visitor.GET()).text(), ":root{}\n");
  signedIn = true;
  assert.equal((await put({ palette, revision: null }, "https://other.test")).status, 403);
  assert.equal((await put({ palette: { canvas: "#222;evil" }, revision: null })).status, 400);
  assert.equal((await put({ palette: { "canvas-text": "#251e2f" }, revision: null })).status, 400);
  assert.equal((await put({ palette: { canvas: "a".repeat(4200) }, revision: null })).status, 413);
  assert.equal(writes, 0);

  const first = await put({ palette, revision: null });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).revision, "1");
  assert.equal(purges, 1);
  signedIn = false;
  const css = await visitor.GET();
  assert.match(css.headers.get("content-type")!, /text\/css/);
  assert.equal(await css.text(), ":root{--sb-canvas:#201830;--sb-accent:#e0fb55;}\n");

  signedIn = true;
  assert.equal((await put({ palette: {}, revision: null })).status, 409);
  competingWrite = true;
  assert.equal((await put({ palette: {}, revision: "1" })).status, 409);
  assert.equal((await (await owner.GET()).json()).revision, "other-editor");
  assert.equal((await put({ palette: {}, revision: "other-editor" })).status, 200);
  assert.equal(purges, 2);
  assert.equal(await (await visitor.GET()).text(), ":root{}\n");

  env.STAGEBOOK_PUBLIC_TEST = "1";
  assert.equal((await put({ palette, revision: "2" })).status, 503);
  assert.equal((await (await owner.GET()).json()).enabled, false);
  delete env.STAGEBOOK_PUBLIC_TEST;

  env.VERCEL_ENV = "preview";
  assert.equal((await put({ palette, revision: "2" })).status, 503);
  assert.equal((await (await owner.GET()).json()).enabled, false);
  assert.equal(writes, 2);
});
