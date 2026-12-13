import test from "node:test";
import assert from "node:assert/strict";
import { withConflictRetry } from "../lib/conflict-retry.ts";

const conflict = () => Response.json({ error: "changed", code: "WORKSPACE_CONFLICT" }, { status: 409 });
const request = () => new Request("https://example.test/api", { method: "POST", body: JSON.stringify({ name: "A" }) });

test("a conflicting save runs the handler again with the same request body", async () => {
  const bodies: unknown[] = [];
  let calls = 0;
  const response = await withConflictRetry(request(), async (attempt) => {
    bodies.push(await attempt.json());
    return ++calls < 3 ? conflict() : Response.json({ ok: true });
  });
  assert.equal(response.status, 200);
  assert.equal(calls, 3);
  assert.deepEqual(bodies, [{ name: "A" }, { name: "A" }, { name: "A" }]);
});

test("a persistent conflict is returned after the attempt limit", async () => {
  let calls = 0;
  const response = await withConflictRetry(request(), async () => { calls++; return conflict(); }, { attempts: 3 });
  assert.equal(response.status, 409);
  assert.equal(calls, 3);
});

test("other conflicts and errors are returned immediately", async () => {
  let calls = 0;
  const other = await withConflictRetry(request(), async () => { calls++; return Response.json({ error: "taken" }, { status: 409 }); });
  assert.equal(other.status, 409);
  const bad = await withConflictRetry(request(), async () => { calls++; return Response.json({ error: "no" }, { status: 400 }); });
  assert.equal(bad.status, 400);
  assert.equal(calls, 2);
});

test("retrying stops when the time budget is spent", async () => {
  let calls = 0;
  const response = await withConflictRetry(request(), async () => { calls++; return conflict(); }, { budgetMs: -1 });
  assert.equal(response.status, 409);
  assert.equal(calls, 1);
});
