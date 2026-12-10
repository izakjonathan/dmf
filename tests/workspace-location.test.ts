import { strict as assert } from "node:assert";
import test from "node:test";
import { controlWorkspaceHref, workspaceLocation, workspacePath, workspaceSlugs, type WorkspacePage } from "../lib/workspace-location.ts";

test("Calendar and the booking workbench have distinct, reloadable URLs", () => {
  assert.equal(workspaceLocation("").page, "Calendar");
  for (const page of Object.keys(workspaceSlugs) as WorkspacePage[]) {
    const url = new URL(workspacePath(page), "https://stagebook.test");
    assert.deepEqual(workspaceLocation(url.search), { page, booking: "", review: "" });
  }
});
test("existing sheet, payment and contract links keep their destinations", () => {
  assert.deepEqual(workspaceLocation("?booking=item", "#confirm-performance"), {page:"Calendar",booking:"item",review:""});
  assert.deepEqual(workspaceLocation("?calendar=item"), {page:"Calendar",booking:"item",review:""});
  assert.deepEqual(workspaceLocation("?booking=item", "#booking-details"), {page:"Bookings",booking:"item",review:""});
  assert.deepEqual(workspaceLocation("?bookingPayments=item"), {page:"Payments",booking:"item",review:""});
  assert.deepEqual(workspaceLocation("?review=item"), {page:"Contracts",booking:"",review:"item"});
});

test("Control opens on Overview and keeps booking actions and reports in Control", () => {
  assert.equal(workspaceLocation("", "", "Overview").page, "Overview");
  for (const [path, destination] of [
    ["/?booking=booking-id#confirm-performance", "Calendar"],
    ["/?review=booking-id", "Contracts"],
    ["/?bookingPayments=booking-id", "Payments"],
    [workspacePath("Tax reporting"), "Tax reporting"],
  ]) {
    const url = new URL(controlWorkspaceHref(path), "https://stagebook.test");
    assert.equal(url.pathname, "/control");
    assert.equal(workspaceLocation(url.search, url.hash, "Overview").page, destination);
  }
});
