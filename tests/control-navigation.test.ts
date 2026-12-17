import { test } from "node:test";
import assert from "node:assert/strict";
import { controlNavigation, controlNavigationIcons } from "../components/control-navigation.ts";
import { controlWorkspaceHref, workspaceLocation, workspacePath, workspaceSlugs } from "../lib/workspace-location.ts";

test("Control navigation includes every existing workspace view once", () => {
  const pages = controlNavigation.flatMap(group => [...group.pages]);
  assert.equal(new Set(pages).size, pages.length);
  assert.deepEqual([...pages].sort(), Object.keys(workspaceSlugs).sort());
  assert.deepEqual(Object.keys(controlNavigationIcons).sort(), [...pages].sort());
});

test("Control directory links round-trip to the existing workspace routes", () => {
  for (const group of controlNavigation) {
    for (const page of group.pages) {
      const url = new URL(controlWorkspaceHref(workspacePath(page)), "https://stagebook.invalid");
      assert.equal(url.pathname, "/control");
      assert.equal(workspaceLocation(url.search, url.hash, "Overview").page, page);
    }
  }
});
