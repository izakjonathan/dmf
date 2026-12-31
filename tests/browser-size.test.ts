import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
function file(from: string, name: string) {
  const base = name.startsWith("@/") ? resolve(root, name.slice(2)) : name.startsWith(".") ? resolve(dirname(from), name) : "";
  return base && [base, base + ".ts", base + ".tsx", base + "/index.ts", base + "/index.tsx"].find((path) => existsSync(path) && statSync(path).isFile());
}
/** Everything a file brings into the browser with it, by what it imports as a value. Types and `import()` cost nothing up front. */
function brings(start: string) {
  const via = new Map<string, string>(), queue: [string, string][] = [[resolve(root, start), start]];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [path, trail] = next;
    for (const [, type, names, name] of readFileSync(path, "utf8").matchAll(/^\s*(?:import|export)\s+(type\s+)?([^;"']*?)from\s+["']([^"']+)["']/gm)) {
      if (type || names.replace(/[{}]/g, "").split(",").map((item) => item.trim()).filter(Boolean).every((item) => item.startsWith("type "))) continue;
      const found = file(path, name), key = found || name;
      if (via.has(key)) continue;
      via.set(key, trail + " > " + name);
      if (found && /\.tsx?$/.test(found)) queue.push([found, trail + " > " + name]);
    }
  }
  return via;
}

test("the pages do not send the server's form checks to the browser", () => {
  for (const page of ["components/Dashboard.tsx", "components/ControlForms.tsx", "components/TaxReporting.tsx", "components/BookingReview.tsx",
    "components/CopenhagenReports.tsx", "components/BookingChangeForm.tsx", "components/Registration.tsx", "components/BookingRegistration.tsx"])
    assert.equal(brings(page).get("zod"), undefined, page);
});

test("the first page does not wait for the screens behind it", () => {
  const first = brings("components/Dashboard.tsx");
  for (const part of ["Insights", "TaxReporting", "ControlForms", "BookingReview", "Contract", "Guide", "CalmNewBooking", "BandPictureEditor"])
    assert.equal(first.get(resolve(root, `components/${part}.tsx`)), undefined, part);
});
