import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hasSampleData, sampleWorkspace } from "../lib/demo-store.ts";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as zod from "zod";
import { empty, type Workspace } from "../lib/model.ts";

const compile = (path: string) => ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test("a password change or signing out other devices ends every older session", async () => {
  let state: Workspace = empty();
  let jar = new Map<string, string>();
  let clock = Date.now();
  class FakeDate extends Date { static now() { return clock; } }
  const cookies = async () => ({
    get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => { jar.set(name, value); },
    delete: (name: string) => { jar.delete(name); },
  });
  const globals = { URL, Response, Request, Buffer, AbortSignal, Date: FakeDate, console };
  const server = {} as Record<string, unknown> & { openSession: (state: Workspace) => Promise<void>; admin: () => Promise<void>; passwordHash: (value: string) => string };
  runInNewContext(compile("../lib/server.ts"), { ...globals, exports: server, process: { env: {
    AUTH_SECRET: "fictional-secret", STAGEBOOK_STORAGE: "postgres", STAGEBOOK_WORKSPACE_DATABASE_URL: "x", STAGEBOOK_WORKSPACE_KEY: "x",
    STAGEBOOK_PAYOUT_KEY: "x", STAGEBOOK_BOOKING_SIGNING_SECRET: "x", SETUP_TOKEN: "x",
  } }, require: (id: string) => {
    if (id === "node:crypto") return crypto;
    if (id === "next/headers") return { cookies };
    if (id === "zod") return zod;
    if (id === "./model") return { empty };
    if (id === "./demo-store") return { demoEnabled: () => false, publicTestEnabled: () => false };
    if (id === "./workspace-db") return { WorkspaceDatabaseError: class extends Error {} };
    if (id === "./conflict-retry") return { withConflictRetry: (req: Request, run: (req: Request) => Promise<Response>) => run(req) };
    if (id === "./workspace-postgres") return {
      postgresWorkspaceEnabled: () => true,
      postgresWorkspaceOperation: async (action: string, data: { state: Workspace }) => {
        if (action === "write") state = structuredClone(data.state);
        return { state: structuredClone(state) };
      },
    };
    return {};
  } });
  const account = {} as { POST: (req: Request) => Promise<Response> };
  let allowed = true, backedUp = false;
  runInNewContext(compile("../app/api/account/route.ts"), { ...globals, exports: account, process: { env: { STAGEBOOK_STORAGE: "postgres" } }, require: (id: string) =>
    id === "zod" ? zod : id === "@/lib/server" ? server : id === "@/lib/workspace-login-throttle" ? { allowDatabaseLogin: async () => allowed } : id === "@/lib/demo-store" ? { hasSampleData, sampleWorkspace } : { lastBackup: async () => null, backupWorkspace: async (_now: Date, label: string) => {
      assert.equal(label, "before-sample-data");
      if (!backedUp) throw Error("Fictional storage failure.");
      return { revision: state.revision };
    } } });
  const post = (body: object, origin = "https://example.test") => account.POST(new Request("https://example.test/api/account", {
    method: "POST", headers: { origin, host: "example.test", "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const refused = (work: Promise<unknown>) => assert.rejects(work, (error: { status?: number }) => error.status === 401);

  const first = "fictional-password-1", second = "fictional-password-2";
  state.auth = { email: "venue@example.test", passwordHash: server.passwordHash(first) };
  await server.openSession(state);
  const mine = jar;
  const lost = new Map(jar);
  await server.admin();

  assert.equal((await post({ action: "password", current: "wrong", next: second })).status, 403);
  assert.equal((await post({ action: "password", current: first, next: "short" })).status, 400);
  assert.equal((await post({ action: "password", current: first, next: first })).status, 400);
  assert.equal((await post({ action: "password", current: first, next: second }, "https://evil.example")).status, 403);
  allowed = false;
  assert.equal((await post({ action: "password", current: first, next: second })).status, 429);
  allowed = true;

  assert.equal((await post({ action: "password", current: first, next: second })).status, 200);
  await server.admin();
  jar = lost;
  await refused(server.admin());
  assert.equal((await post({ action: "password", current: second, next: first })).status, 401);

  jar = mine;
  const other = new Map(mine);
  assert.equal((await post({ action: "signOutOthers", current: second })).status, 200);
  await server.admin();
  jar = other;
  await refused(server.admin());

  // The sample data needs the password and a fresh backup, keeps this session and works once.
  jar = mine;
  const untouched = structuredClone(state);
  assert.equal((await post({ action: "sampleData", current: "wrong" })).status, 403);
  assert.equal((await post({ action: "sampleData", current: second })).status, 503);
  assert.deepEqual(structuredClone(state), untouched);
  backedUp = true;
  assert.equal((await post({ action: "sampleData", current: second })).status, 200);
  assert.ok(hasSampleData(state));
  await server.admin();
  assert.equal((await post({ action: "sampleData", current: second })).status, 409);

  jar = mine;
  clock += 9 * 3_600_000;
  await refused(server.admin());
  jar = new Map([["stagebook_session", "9999999999999:x." + "0".repeat(64)]]);
  await refused(server.admin());
});
