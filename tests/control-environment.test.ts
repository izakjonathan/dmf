import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../app/control/environment.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const production = "https://stagebook.example.test";

function environment(env: Record<string, string>) {
  const exports = {} as { controlAvailable: () => boolean; controlProductionOrigin: () => string | null };
  runInNewContext(code, { exports, URL, process: { env }, require: () => ({}) });
  return exports;
}

test("Control production is opt-in and accepts only its exact HTTPS origin", () => {
  assert.equal(environment({ VERCEL_ENV: "production" }).controlAvailable(), false);
  assert.equal(environment({ VERCEL_ENV: "production", CONTROL_PUBLIC_ORIGIN: production + "/control" }).controlAvailable(), false);
  const release = environment({ VERCEL_ENV: "production", CONTROL_PUBLIC_ORIGIN: production });
  assert.equal(release.controlAvailable(), true);
  assert.equal(release.controlProductionOrigin(), production);
});

test("a preview without sample data never opens Control", () => {
  assert.equal(environment({ VERCEL_ENV: "preview", CONTROL_PUBLIC_ORIGIN: production, VERCEL_GIT_COMMIT_REF: "stagebook-control-m1" }).controlAvailable(), false);
});

test("a sample-data preview opens Control without a stored workspace, and never in production", () => {
  const sample = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "another-branch", STAGEBOOK_DEMO: "1" };
  assert.equal(environment(sample).controlAvailable(), true);
  assert.equal(environment({ ...sample, STAGEBOOK_DEMO: "" }).controlAvailable(), false);
  assert.equal(environment({ ...sample, STAGEBOOK_STORAGE: "postgres" }).controlAvailable(), false);
  assert.equal(environment({ ...sample, VERCEL_ENV: "production" }).controlAvailable(), false);
});
