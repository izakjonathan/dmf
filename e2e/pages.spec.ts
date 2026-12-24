import { expect, test } from "@playwright/test";
import { computerSize, expectFits, phoneSize, watch } from "./stagebook";

const views = ["", "?view=bookings", "?view=calendar", "?view=payments", "?view=contracts", "?view=musicians", "?view=reports", "?view=tax-reporting", "?view=venue", "?view=dashboard"];
const pages = [...views.map((view) => "/" + view), "/directory", "/register/demo", "/register/demo-contract"];

for (const path of pages) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${path} opens in ${scheme}`, async ({ page }) => {
      const problems = watch(page);
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript((value) => localStorage.setItem("stagebook-scheme", value), scheme);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).or(page.locator("main h2")).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectFits(page);
      expect(problems).toEqual([]);
    });
  }
}

test("a phone opens on Tonight, a computer on Today, and turning a phone keeps it on Tonight", async ({ page }) => {
  const first = page.getByRole("heading", { level: 1 });
  await page.setViewportSize(phoneSize);
  await page.goto("/");
  await expect(first).toHaveText("Tonight");
  await page.setViewportSize({ width: phoneSize.height, height: phoneSize.width });
  await expect(first).toHaveText("Tonight");
  await expectFits(page);
  await page.setViewportSize(computerSize);
  await expect(first).toHaveText("Today");
});

test("the top bar fits with a number on every page that can have one", async ({ page }) => {
  // Copies of a booking that waits for the venue, some of them ready to pay, so the numbers get two digits.
  await page.route("**/api/workspace**", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const sample = data.bookings?.find((entry: { act: string }) => entry.act === "Sofie Lund Trio");
    if (sample) for (let index = 0; index < 24; index += 1) data.bookings.push({ ...sample, id: crypto.randomUUID(), act: `Copy ${index}`,
      ...(index % 2 && { workflow: { label: "Ready to pay", action: "pay" } }) });
    await route.fulfill({ response, json: data });
  });
  await page.setViewportSize(computerSize);
  await page.goto("/");
  const bar = page.getByRole("banner");
  await expect(bar.getByRole("button", { name: /^Payments \d\d/ })).toBeVisible();
  // A phone on its side, and both sides of each width where the bar changes.
  for (const width of [821, 844, 932, 961, 1024, 1101, 1260, 1261, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectFits(page);
    const [outer, last] = [(await bar.boundingBox())!, (await bar.getByRole("button", { name: "New booking" }).boundingBox())!];
    expect(last.x + last.width, `New booking stays inside the bar at ${width}`).toBeLessThanOrEqual(outer.x + outer.width);
  }
});

test("a broken link says what to do", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can’t find this page");
  await expect(page.getByRole("link", { name: "Go to Stagebook" })).toBeVisible();
  await expectFits(page);
  for (const path of ["/b/", "/register/"]) {
    await page.goto(path + "0".repeat(64));
    await expect(page.getByRole("alert").filter({ hasText: /ask (them|the venue) for a new/i })).toBeVisible();
    await expectFits(page);
  }
});

test("links to the old control center still open the right page", async ({ page }) => {
  for (const [old, now] of [["/control", "/"], ["/control?view=payments", "/?view=payments"], ["/control?booking=x#booking-details", "/?booking=x#booking-details"], ["/control?directory=1", "/directory"]]) {
    await page.goto(old);
    const url = new URL(page.url());
    expect(url.pathname + url.search + url.hash).toBe(now);
  }
});

test("New booking fills the window exactly, and tapping a field never zooms the page", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /maximum-scale=1/);
  await page.getByRole("button", { name: "New booking" }).first().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  const edges = () => dialog.evaluate((element) => { const { top, bottom } = element.getBoundingClientRect(); return [Math.round(top), Math.round(bottom) - window.innerHeight]; });
  await expect.poll(edges).toEqual([0, 0]);
});

test("the dock's capsule follows a finger and opens the page it is let go on", async ({ page }) => {
  await page.setViewportSize(phoneSize);
  await page.goto("/");
  const dock = page.locator(".control-tabbar"), title = page.getByRole("heading", { level: 1 });
  const middle = async (name: RegExp) => { const box = (await dock.getByRole("button", { name }).boundingBox())!; return [box.x + box.width / 2, box.y + box.height / 2] as const; };
  const away = async (name: RegExp) => { const box = (await page.locator(".calm-tab-pill").boundingBox())!; return Math.abs(box.x + box.width / 2 - (await middle(name))[0]); };
  await expect(title).toHaveText("Tonight");
  await page.mouse.move(...await middle(/Tonight/));
  await page.mouse.down();
  await page.mouse.move(...await middle(/Payments/), { steps: 12 });
  await expect(title).toHaveText("Tonight");
  await page.mouse.up();
  await expect(title).toHaveText("Payments");
  await expect.poll(() => away(/Payments/)).toBeLessThan(2);

  // More opens a sheet and stays marked while it is open. Closing it brings the capsule back.
  await dock.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("region", { name: "Workspace options" }).last()).toBeVisible();
  await expect.poll(() => away(/More/)).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect.poll(() => away(/Payments/)).toBeLessThan(2);
  await dock.getByRole("button", { name: /Bookings/ }).click();
  await expect(title).toHaveText("Bookings");
});

test("Today opens the chosen act with its facts, and shows what needs the venue as tiles", async ({ page }) => {
  await page.setViewportSize(computerSize);
  await page.goto("/");
  const lineup = page.getByRole("region", { name: "Tonight" });
  const acts = lineup.locator("li > button");
  await expect(acts.first()).toBeVisible();
  for (let index = 0; index < await acts.count(); index += 1) {
    await acts.nth(index).click();
    await expect(acts.nth(index)).toHaveAttribute("aria-pressed", "true");
    // Only the chosen act shows its facts.
    await expect(lineup.locator("dl")).toHaveCount(1);
    await expect(lineup.getByRole("listitem").nth(index).locator("dl")).toContainText(/Musicians.*joined.*Contracts.*signed.*Fees/);
  }

  const needs = page.getByRole("region", { name: /^Needs you/ });
  const tiles = needs.getByRole("listitem");
  await expect(tiles.first()).toBeVisible();
  const count = Number((await needs.getByRole("heading").innerText()).match(/\d+/)![0]);
  await expect(tiles).toHaveCount(Math.min(count, 3));
  if (count > 3) {
    await needs.getByRole("button", { name: `Show all ${count}` }).click();
    await expect(tiles).toHaveCount(count);
  }
  await expect(tiles.first().locator(".tile-picture > .band-picture")).toBeVisible();
  await expectFits(page);
  const act = tiles.first().locator(".needs-act");
  const name = await act.innerText();
  await act.click();
  await expect(page.getByRole("dialog").getByRole("heading", { name }).or(page.locator(".booking-dashboard").getByRole("heading", { name })).first()).toBeVisible();

  await page.goto("/");
  await lineup.getByRole("button", { name: "Running order" }).click();
  await expect(page.locator(".calm-run")).toBeVisible();
});
