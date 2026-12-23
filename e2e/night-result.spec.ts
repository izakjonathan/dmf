import { expect, test } from "@playwright/test";
import { booking, computerSize, expectFits, fillNewBooking, newShow, phoneSize, today, watch } from "./stagebook";

// The result of a night is for a computer only.
test.beforeEach(({ page }) => page.setViewportSize(computerSize));

test("the manager enters bar sales and sees the result, and a phone shows neither", async ({ page }) => {
  const problems = watch(page);
  const show = newShow("Paper Lantern");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show);
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);

  await page.goto(`/?calendar=${id}`);
  const night = page.getByRole("region", { name: /^Result/ });
  await expect(night).toContainText("Not complete");
  await expect(night).toContainText(`Tickets sold for ${show.act}`);
  await expect(night).toContainText("Before drinks, staff and other costs.");
  const figures = async () => (await (await page.request.get("/api/night-results?date=" + today())).json()).night;
  const before = await figures();

  // Other tests share this night, so the amount may be there already.
  const enter = async (amount: string) => {
    await night.getByRole("button", { name: /bar sales/ }).click();
    await night.getByLabel("Bar sales, kr. excl. VAT").fill(amount);
    await night.getByLabel("Your name").fill("Sample Manager");
    await night.getByRole("button", { name: "Save" }).click();
    await expect(night.getByLabel("Your name")).toHaveCount(0);
  };
  await enter("12345.5");
  await expect(night).toContainText("12.345,50 kr.");
  await expect(night).toContainText("Sample Manager");
  const after = await figures();
  expect(after.bar.amount).toBe(1234550);
  expect(after.result).toBe(before.result + 1234550 - (before.bar?.amount ?? 0));
  await expectFits(page);

  await page.goto("/?view=reports");
  const nights = page.getByRole("region", { name: /^Nights/ });
  await expect(nights).toContainText("12.345,50 kr.");
  await nights.getByRole("button", { name: new RegExp(show.act) }).click();
  await expect(nights.getByRole("region", { name: /^Result/ })).toContainText("Sample Manager");
  await expectFits(page);

  await page.setViewportSize(phoneSize);
  for (const path of ["/", "/?view=reports", "/?view=dashboard", "/?view=payments", "/?view=calendar&order=1", `/?calendar=${id}`]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.getByText(/bar sales|12\.345,50|Before drinks/i)).toHaveCount(0);
  }
  expect(await (await page.request.get("/api/workspace?desk=1")).text()).not.toMatch(/barSales|1234550/);
  await page.setViewportSize(computerSize);

  await page.goto(`/?calendar=${id}`);
  await enter("");
  await expect(night).toContainText("Not entered");
  expect(problems).toEqual([]);
});

test("a second person sees that bar sales were changed before replacing them", async ({ page }) => {
  const show = newShow("Glass Harbour");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show);
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);
  await page.goto(`/?calendar=${id}`);
  const night = page.getByRole("region", { name: /^Result/ });
  await night.getByRole("button", { name: /bar sales/ }).click();

  const { night: now } = await (await page.request.get("/api/night-results?date=" + today())).json();
  const other = await page.request.post("/api/night-results", { headers: { origin: new URL(page.url()).origin },
    data: { date: today(), amount: 50000, by: "Someone Else", seen: now.bar?.at ?? null } });
  expect(other.ok()).toBe(true);

  await night.getByLabel("Bar sales, kr. excl. VAT").fill("700");
  await night.getByLabel("Your name").fill("Sample Manager");
  await night.getByRole("button", { name: "Save" }).click();
  await expect(night.getByRole("alert")).toContainText("It now says 500 kr., entered by Someone Else.");
  await night.getByRole("button", { name: "Save" }).click();
  await expect(night).toContainText("700 kr.");
});
