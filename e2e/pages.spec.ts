import { expect, test } from "@playwright/test";
import { computerSize, expectFits, phoneSize, watch } from "./stagebook";

const views = ["", "?view=bookings", "?view=calendar", "?view=payments", "?view=contracts", "?view=musicians", "?view=reports", "?view=tax-reporting", "?view=venue"];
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
