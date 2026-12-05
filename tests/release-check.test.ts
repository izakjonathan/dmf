import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../scripts/check-stagebook-release.mjs", import.meta.url));
const code = readFileSync(new URL("../public/Code.gs", import.meta.url), "utf8");

const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 15_000 });

function snapshots(t: import("node:test").TestContext) {
  const temp = mkdtempSync(join(tmpdir(), "stagebook-release-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const head = join(temp, "saved.gs");
  const deployed = join(temp, "version.gs");
  return {
    head,
    deployed,
    args: ["--head-file=" + head, "--deployed-file=" + deployed, "--deployed-version=25"],
  };
}

test("repository-only release check verifies parity without claiming a deployed match", () => {
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /matches TypeScript source/);
  assert.match(result.stdout, /not checked \(no snapshots supplied\)/);
});

test("matching Apps Script snapshots ignore copy/paste line endings and remain untouched", (t) => {
  const { head, deployed, args } = snapshots(t);
  const copied = code.replace(/\r?\n/g, "\r\n") + "\r\n";
  writeFileSync(head, copied);
  writeFileSync(deployed, code);
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /deployment v25 snapshot \(operator supplied\)/);
  assert.match(result.stdout, /Repository vs saved HEAD: match/);
  assert.match(result.stdout, /Repository vs deployment snapshot: match/);
  assert.equal(readFileSync(head, "utf8"), copied);
  assert.equal(readFileSync(deployed, "utf8"), code);
});

test("release check distinguishes a deployed drift from saved HEAD without printing code", (t) => {
  const { head, deployed, args } = snapshots(t);
  const privateMarker = "snapshot-content-must-not-be-printed";
  writeFileSync(head, code);
  writeFileSync(deployed, code + "\n// " + privateMarker + "\n");
  const result = run(...args);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Repository vs saved HEAD: match/);
  assert.match(result.stdout, /Repository vs deployment snapshot: DIFFER/);
  assert.match(result.stdout, /Saved HEAD vs deployment snapshot: DIFFER/);
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(privateMarker));
});

test("partial and non-Stagebook snapshots fail closed without leaking paths or text", (t) => {
  const { head, deployed, args } = snapshots(t);
  const result = run("--head-file=" + head);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /both snapshot files and the active deployment version/);
  assert.ok(!result.stderr.includes(head));

  writeFileSync(head, code);
  writeFileSync(deployed, "accidentally-pasted-private-text");
  const invalid = run(...args);
  assert.equal(invalid.status, 2);
  assert.match(invalid.stderr, /does not look like the Stagebook Code.gs file/);
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /accidentally-pasted-private-text/);
});
