import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../app/control/environment.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const production = "https://stagebook.example.test";
const preview = "https://control-preview.example.test";

function environment(env: Record<string, string>) {
  const exports = {} as { controlAvailable: () => boolean; controlLinkOrigin: (value: string) => string | null };
  runInNewContext(code, { exports, URL, process: { env }, require: () => ({}) });
  return exports;
}

test("Control production is opt-in and accepts only its exact HTTPS origin for email links", () => {
  assert.equal(environment({ VERCEL_ENV: "production" }).controlAvailable(), false);
  assert.equal(environment({ VERCEL_ENV: "production", CONTROL_PUBLIC_ORIGIN: production + "/control" }).controlAvailable(), false);
  const release = environment({ VERCEL_ENV: "production", CONTROL_PUBLIC_ORIGIN: production });
  assert.equal(release.controlAvailable(), true);
  assert.equal(release.controlLinkOrigin(production), production);
  assert.equal(release.controlLinkOrigin(preview), null);
  assert.equal(release.controlLinkOrigin(production + "/control"), null);
});

test("the development preview retains its branch boundary with production variables present", () => {
  const env = { VERCEL_ENV: "preview", CONTROL_PUBLIC_ORIGIN: production, VERCEL_BRANCH_URL: new URL(preview).hostname };
  assert.equal(environment({ ...env, VERCEL_GIT_COMMIT_REF: "another-branch" }).controlAvailable(), false);
  const branch = environment({ ...env, VERCEL_GIT_COMMIT_REF: "stagebook-control-m1" });
  assert.equal(branch.controlAvailable(), true);
  assert.equal(branch.controlLinkOrigin(preview), preview);
  assert.equal(branch.controlLinkOrigin(production), null);
});

test("a sample-data preview opens Control without a stored workspace, and never in production", () => {
  const sample = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "another-branch", STAGEBOOK_DEMO: "1" };
  assert.equal(environment(sample).controlAvailable(), true);
  assert.equal(environment({ ...sample, STAGEBOOK_DEMO: "" }).controlAvailable(), false);
  assert.equal(environment({ ...sample, STAGEBOOK_STORAGE: "postgres" }).controlAvailable(), false);
  assert.equal(environment({ ...sample, VERCEL_ENV: "production" }).controlAvailable(), false);
});
