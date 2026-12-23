import { expect, test } from "@playwright/test";
import { watch } from "./stagebook";

const views = ["", "?view=bookings", "?view=calendar", "?view=payments", "?view=contracts", "?view=musicians", "?view=reports", "?view=tax-reporting", "?view=venue"];
const pages = [...views.map((view) => "/control" + view), ...views.map((view) => "/" + view), "/register/demo", "/register/demo-contract"];

for (const path of pages) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${path} opens in ${scheme}`, async ({ page }) => {
      const problems = watch(page);
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript((value) => localStorage.setItem("stagebook-scheme", value), scheme);
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).or(page.locator("main h2")).first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, "nothing sticks out sideways").toBeLessThanOrEqual(0);
      expect(problems).toEqual([]);
    });
  }
}
