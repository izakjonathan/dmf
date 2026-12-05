import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const codePath = fileURLToPath(new URL("../public/Code.gs", import.meta.url));
const generator = fileURLToPath(new URL("./sync-booking-workflow.mjs", import.meta.url));
const allowed = new Set(["git-ref", "head-file", "deployed-file", "deployed-version"]);
const maxSourceBytes = 2 * 1024 * 1024;

function usage() {
  console.log([
    "Usage: npm run check:release -- [--git-ref=<local Git ref>]",
    "       [--head-file=<path> --deployed-file=<path> --deployed-version=<number>]",
    "",
    "Without snapshots, checks repository workflow parity only.",
    "With snapshots, exits nonzero if any of the three source copies differ.",
    "No network requests, script execution in Google, or file writes.",
  ].join("\n"));
}

function argumentsFrom(args) {
  const values = new Map();
  for (const arg of args) {
    const match = /^--([\w-]+)=(.+)$/.exec(arg);
    if (!match || !allowed.has(match[1]) || values.has(match[1])) {
      throw Error("Invalid or repeated option. Run with --help for usage.");
    }
    values.set(match[1], match[2]);
  }
  const snapshots = ["head-file", "deployed-file", "deployed-version"];
  const count = snapshots.filter((key) => values.has(key)).length;
  if (count !== 0 && count !== snapshots.length)
    throw Error("Provide both snapshot files and the active deployment version together.");
  if (count && !/^[1-9]\d{0,8}$/.test(values.get("deployed-version")))
    throw Error("The Apps Script deployment version must be a positive integer.");
  return values;
}

function readSnapshot(path, label) {
  let content;
  try {
    const stats = statSync(path);
    if (!stats.isFile() || stats.size > maxSourceBytes) throw Error();
    content = readFileSync(path, "utf8");
  } catch {
    // Don't print the user's file paths or text from an accidental paste.
    throw Error("Could not read " + label + "; use a regular UTF-8 Code.gs file (max 2 MiB).");
  }
  return content;
}

function fingerprint(content, label) {
  if (
    !content.includes("Stagebook spreadsheet adapter") ||
    !content.includes("function bookingSheetEdited(")
  ) {
    throw Error(label + " does not look like the Stagebook Code.gs file.");
  }
  // Apps Script browser copy/paste may adjust CRLF or the final newline.
  const normalized = content.replace(/\r\n/g, "\n").replace(/\n+$/, "");
  return createHash("sha256").update(normalized).digest("hex");
}

function git(args, error) {
  const result = spawnSync("git", ["-c", "protocol.allow=never", ...args], {
    env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
    cwd: root, encoding: "utf8", maxBuffer: maxSourceBytes, timeout: 15_000,
  });
  if (result.status !== 0) throw Error(error);
  return result.stdout;
}

function repositoryCopy(ref) {
  if (!ref) return { label: "Repository working copy (public/Code.gs)", content: readSnapshot(codePath, "repository source") };
  const id = git(["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"],
    "Could not resolve the local Git ref. Fetch it separately if needed.").trim();
  if (!/^[\da-f]{40,64}$/.test(id)) throw Error("The local Git ref did not resolve to a commit.");
  return { label: "Repository Git commit " + id, content: git(["show", id + ":public/Code.gs"],
    "Could not read public/Code.gs from that Git commit.") };
}

function check(values) {
  const repository = repositoryCopy(values.get("git-ref"));
  const repositoryDigest = fingerprint(repository.content, "Repository source");
  let drift = false;
  const parity = spawnSync(process.execPath, [generator, "--check"], {
    cwd: root, encoding: "utf8", maxBuffer: 1024 * 1024, timeout: 30_000,
  });

  console.log(repository.label + " (SHA-256): " + repositoryDigest);
  if (parity.status === 0) {
    console.log("Generated workflow in the current checkout: matches TypeScript source.");
  } else {
    console.log("Generated workflow in the current checkout: check failed. Install dependencies and run npm run check:workflow for details.");
    drift = true;
  }

  if (!values.has("head-file")) {
    console.log("Apps Script saved HEAD and deployed version: not checked (no snapshots supplied).");
    return drift ? 1 : 0;
  }

  const headLabel = "Apps Script saved HEAD snapshot";
  const deployedLabel = "Apps Script deployment v" + values.get("deployed-version") + " snapshot (operator supplied)";
  const head = fingerprint(readSnapshot(values.get("head-file"), headLabel), headLabel);
  const deployed = fingerprint(readSnapshot(values.get("deployed-file"), deployedLabel), deployedLabel);
  console.log(headLabel + " (SHA-256): " + head);
  console.log(deployedLabel + " (SHA-256): " + deployed);
  console.log("Repository vs saved HEAD: " + (repositoryDigest === head ? "match" : "DIFFER"));
  console.log("Repository vs deployment snapshot: " + (repositoryDigest === deployed ? "match" : "DIFFER"));
  console.log("Saved HEAD vs deployment snapshot: " + (head === deployed ? "match" : "DIFFER"));
  return drift || repositoryDigest !== head || repositoryDigest !== deployed ? 1 : 0;
}

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") usage();
  else process.exitCode = check(argumentsFrom(args));
} catch (error) {
  console.error("Stagebook release check: " + error.message);
  process.exitCode = 2;
}
