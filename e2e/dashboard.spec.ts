import { expect, test } from "@playwright/test";
import { computerSize, expectFits, phoneSize, today, watch } from "./stagebook";

const day = (offset: number) => new Date(Date.parse(today() + "T12:00:00Z") + offset * 86_400_000).toISOString().slice(0, 10);

/** Three weeks of made-up nights, so there is something to compare. */
const nights = Array.from({ length: 9 }, (_, index) => {
  const sold = 40 + index * 10;
  return { date: day(-1 - index * 2), tickets: sold * 8000, fees: 300000, missing: index ? 0 : 1, bar: index % 4 ? sold * 9000 : null, result: sold * 17000 - 300000,
    acts: [{ id: crypto.randomUUID(), act: `Sample Act ${index}`, genre: index % 2 ? "Jazz" : "Soul", tickets: sold * 8000, fees: 300000, sold, missing: index ? 0 : 1 }] };
});

test("the dashboard follows the period, the measure and the month, and starts a booking on a free date", async ({ page, isMobile }) => {
  const problems = watch(page);
  await page.route("**/api/night-results?from=*", (route) => route.fulfill({ json: { nights } }));
  await page.goto("/?view=dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dashboard");
  const months = page.getByRole("region", { name: "Month by month" });
  const part = async (name: string) => { if (isMobile) await page.getByRole("group", { name: "Part of the dashboard" }).getByRole("button", { name }).click(); };
  if (isMobile) await page.getByLabel("Period").selectOption({ label: "12 months" });
  else await page.getByRole("button", { name: "12 months" }).click();
  await expect(months.getByRole("listitem").filter({ has: page.getByRole("button", { name: / 20\d\d: / }) })).toHaveCount(12);
  await months.getByRole("button", { name: "Shows", exact: true }).click();
  const month = months.getByRole("button", { name: /: shows [1-9]/ }).last();
  await month.click();
  await expect(month).toHaveAttribute("aria-pressed", "true");
  await expect(months.getByRole("button", { name: /Sample Act/ }).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Worth knowing" })).toContainText("missing numbers");
  // A phone shows neither bar sales nor the result.
  await expect(page.getByRole("heading", { name: isMobile ? "Ticket income" : "Result", exact: true })).toBeVisible();
  await expect(page.getByText("Bar sales", { exact: true })).toHaveCount(isMobile ? 0 : 1);
  await expectFits(page);

  await part("What sells");
  const genres = page.getByRole("region", { name: "Genres" });
  await expect(genres.getByRole("listitem")).toHaveCount(2);
  await genres.getByRole("button", { name: "Left after fees" }).click();
  await expect(genres).toContainText("Ticket income minus musician fees");
  await expect(page.getByRole("region", { name: "Worth booking again" })).toBeVisible();
  await expectFits(page);
  await part("Overview");
  if (isMobile) await expect(page.getByRole("region", { name: "Next eight weeks" })).toHaveCount(0);
  await part("Dates");

  await page.getByRole("region", { name: "Next eight weeks" }).getByRole("button", { name: /free\. New booking$/ }).last().click();
  const dialog = page.getByRole("dialog", { name: "New booking" });
  await dialog.locator('[name="act"]').fill("Dated Act");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(dialog.locator('[name="date"]')).not.toHaveValue("");
  expect(problems).toEqual([]);
});

test("a phone never asks for bar sales", async ({ page }) => {
  for (const [size, bar] of [[phoneSize, "no"], [computerSize, "yes"]] as const) {
    await page.setViewportSize(size);
    const asked = page.waitForRequest((request) => request.url().includes("night-results?from="));
    await page.goto("/?view=dashboard");
    expect(new URL((await asked).url()).searchParams.get("bar")).toBe(bar);
  }
  const answer = async (bar: string) => (await page.request.get(`/api/night-results?from=${day(-90)}&bar=${bar}`)).json();
  expect(JSON.stringify(await answer("no"))).not.toMatch(/"bar"|"result"/);
  expect((await page.request.get("/api/night-results?from=2026-01-01")).status()).toBe(400);
});

test("a new user is offered the tour once, and every guide runs to the end", async ({ page }) => {
  test.slow();
  const problems = watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Take the tour" }).click();
  const tour = page.locator(".guide-tour");
  const run = async () => {
    for (;;) {
      await expect(tour.getByRole("heading")).toBeVisible();
      const card = (await tour.locator(".guide-card").boundingBox())!, size = page.viewportSize()!;
      expect(card.width).toBeGreaterThan(200);
      expect(size.width).toBeGreaterThan(card.width);
      const next = tour.getByRole("button", { name: "Next", exact: true });
      if (!await next.count()) break;
      await next.click();
    }
    await expectFits(page);
  };
  await run();
  await tour.getByRole("button", { name: "Done" }).click();
  const list = page.getByRole("dialog", { name: "Show me how" });
  await expect(list).toContainText("1 of 7 done");
  for (const name of ["Follow a booking", "Send contracts", "Confirm who played", "Pay the musicians", "Read the dashboard"]) {
    await list.getByRole("button", { name: new RegExp(name) }).click();
    await run();
    await tour.getByRole("button", { name: "Done" }).click();
  }
  await list.getByRole("button", { name: /Make a booking/ }).click();
  await run();
  await tour.getByRole("button", { name: "Start a booking" }).click();
  await expect(page.getByRole("dialog", { name: "New booking" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("New to Stagebook?")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the full tour can be started again after the offer is hidden, and stopped on the way", async ({ page }) => {
  test.slow();
  const problems = watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Hide", exact: true }).click();
  await expect(page.getByText("New to Stagebook?")).toHaveCount(0);
  const tour = page.locator(".guide-tour"), list = page.getByRole("dialog", { name: "Show me how" });
  const next = tour.getByRole("button", { name: "Next", exact: true });
  const start = async () => {
    await page.getByRole("button", { name: "More", exact: true }).first().click();
    await page.getByRole("button", { name: "Show me how" }).locator("visible=true").click();
    await list.getByRole("button", { name: "Take the full tour" }).click();
    await expect(tour).toContainText("Find your way around");
  };
  await start();
  await next.click();
  await tour.getByRole("button", { name: "Stop" }).click();
  await expect(tour).toHaveCount(0);
  await start();
  const parts = new Set<string>();
  for (;;) {
    parts.add((await tour.locator(".guide-words > p").first().textContent())!.replace(/\d+ of \d+$/, ""));
    if (!await next.count()) break;
    await next.click();
  }
  expect(parts.size).toBe(7);
  await tour.getByRole("button", { name: "Done" }).click();
  await expect(list).toContainText("7 of 7 done");
  await expectFits(page);
  expect(problems).toEqual([]);
});

test("the sign-in page is one card with two fields, in light and dark", async ({ page }) => {
  await page.route("**/api/workspace?desk=1", (route) => route.fulfill({ json: { mode: "login" } }));
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeInViewport();
    await expectFits(page);
  }
});
