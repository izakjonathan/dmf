import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { controlPermissions, controlRole, directoryChange, venueIdSchema } from "../app/control/directory-model.ts";

const source = readFileSync(new URL("../app/control/directory/route.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const venue = "00000000-0000-4000-8000-000000000011";
const other = "00000000-0000-4000-8000-000000000012";
const band = { kind: "band", create: true, id: "00000000-0000-4000-8000-000000000041", name: "Fictional band" };

function fixture() {
  const exports = {} as Record<"GET" | "POST", (req: Request) => Promise<Response>>;
  const identity = { preview: true, subject: null as string | null, role: "admin", authBroken: false, productionOrigin: null as string | null };
  const calls: unknown[] = [];
  runInNewContext(code, { exports, URL, Response, require: (id: string) => {
    if (id === "../directory-model") return { controlPermissions, directoryChange, venueIdSchema };
    if (id === "../environment") return { controlAvailable: () => identity.preview, controlProductionOrigin: () => identity.productionOrigin };
    if (id === "../auth") return { controlActor: async () => {
      if (identity.authBroken) throw Error("Synthetic configuration error");
      return identity.subject;
    } };
    if (id === "../runtime-db") return {
      DirectoryConflict: class extends Error {},
      listMemberships: async (actor: string) => {
        calls.push(["membership", actor]);
        return controlRole(identity.role) ? [{ id: venue, role: identity.role }] : [];
      },
      readDirectory: async (actor: string, selected: string) => {
        calls.push(["read", actor, selected]);
        return { musicians: [], bands: [] };
      },
      saveDirectoryEntry: async (actor: string, selected: string, data: unknown) => calls.push(["write", actor, selected, data]),
    };
    throw Error(id);
  } });
  const get = (selected = venue) => exports.GET(new Request("https://example.test/control/directory?venue=" + selected));
  const post = (body: unknown, selected = venue, origin = "https://example.test") => exports.POST(new Request(
    "https://example.test/control/directory?venue=" + selected,
    { method: "POST", headers: { origin }, body: JSON.stringify(body) },
  ));
  return { identity, calls, get, post, handler: exports };
}

test("the directory denies anonymous and non-preview requests before using PostgreSQL", async () => {
  const f = fixture();
  assert.equal((await f.get()).status, 401);
  assert.equal((await f.post(band)).status, 401);
  f.identity.preview = false;
  assert.equal((await f.get()).status, 404);
  f.identity.preview = true;
  f.identity.authBroken = true;
  const unavailable = await f.get();
  assert.equal(unavailable.status, 503);
  assert.doesNotMatch(await unavailable.text(), /configuration error/);
  assert.deepEqual(f.calls, []);
});

test("the API rejects requests for another venue and ignores no client claims", async () => {
  const f = fixture();
  f.identity.subject = "fictional-user";
  assert.equal((await f.get(other)).status, 403);
  assert.equal((await f.post(band, other)).status, 403);
  assert.equal((await f.post({ ...band, actor: "forged" })).status, 400);
  assert.equal((await f.post(band, venue, "https://other.example.test")).status, 403);
  assert.ok(f.calls.every(([operation]: any) => operation === "membership"));
});

test("admin and booker can write, finance can only read, staff cannot enter", async () => {
  const f = fixture();
  f.identity.subject = "fictional-user";
  for (const role of ["admin", "booker", "finance", "staff"]) {
    f.identity.role = role;
    const read = await f.get();
    assert.equal(read.status, role === "staff" ? 403 : 200);
    assert.equal(read.headers.get("Cache-Control"), "private, no-store");
    assert.equal((await f.post(band)).status, role === "admin" || role === "booker" ? 204 : 403);
  }
  assert.equal(f.calls.filter(([operation]: any) => operation === "write").length, 2);
});


test("the production directory supports the configured host behind a proxy", async () => {
  const f = fixture();
  f.identity.subject = "fictional-user";
  f.identity.productionOrigin = "https://stagebook.example.test";
  const url = "http://server.internal/control/directory?venue=" + venue;
  assert.equal((await f.handler.GET(new Request(url, { headers: { Host: "other.example.test" } }))).status, 404);
  assert.equal((await f.handler.GET(new Request(url, { headers: { Host: "stagebook.example.test" } }))).status, 200);
  assert.equal((await f.handler.POST(new Request(url, {
    method: "POST",
    headers: { Host: "stagebook.example.test", Origin: "https://stagebook.example.test" },
    body: JSON.stringify(band),
  }))).status, 204);
});
