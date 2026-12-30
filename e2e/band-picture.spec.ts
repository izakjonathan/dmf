import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { booking, emailedLink, expectFits, fillNewBooking, newShow, visitor, watch } from "./stagebook";

const jpeg = (background: string) => sharp({ create: { width: 1200, height: 900, channels: 3, background } }).jpeg().toBuffer();

test("a band replaces its gradient with its own picture, and the venue can take it away", async ({ page, browser }) => {
  const problems = watch(page);
  const show = newShow("Silver Window");
  await page.goto("/");
  const dialog = await fillNewBooking(page, show);
  await dialog.getByRole("button", { name: "Save and email the band" }).click();
  await expect(dialog).toBeHidden();
  const { id } = await booking(page, show);

  const band = await visitor(browser);
  const trouble = watch(band.page);
  await band.page.goto(await emailedLink(page, "contactLink", id));
  const hero = band.page.locator(".today-stage > .band-picture");
  await expect(hero).not.toHaveAttribute("data-photo");
  await expect(band.page.getByRole("heading", { name: "Your picture" })).toHaveCount(0);
  await band.page.getByRole("button", { name: "Add show details" }).click();
  await band.page.getByLabel("Number of sets").fill("1");
  await band.page.getByLabel("Minutes per set").fill("45");
  await band.page.getByLabel("Number of musicians").fill("2");
  await band.page.getByLabel(/I acknowledge/).check();
  await band.page.getByRole("button", { name: "Save show details" }).click();

  const editor = band.page.getByRole("region", { name: "Your picture" });
  await editor.getByLabel("Choose a picture").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(editor.getByRole("alert")).toContainText("can’t be opened");
  await editor.getByLabel("Choose a picture").setInputFiles({ name: "band.jpg", mimeType: "image/jpeg", buffer: await jpeg("#245a3c") });
  await expect(editor.getByText("Picture saved.")).toBeVisible();
  await expect(hero).toHaveAttribute("data-photo", "true");
  const picture = editor.getByRole("img", { name: "The band’s picture" });
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1200);
  // The band chooses what stays in view, and every copy of the picture follows.
  await editor.getByRole("button", { name: /^Point to keep in view: 50% from the left, 50% from the top/ }).focus();
  for (let press = 0; press < 3; press++) await band.page.keyboard.press("Shift+ArrowUp");
  await editor.getByRole("button", { name: "Save position" }).click();
  await expect(editor.getByText("Position saved.")).toBeVisible();
  await expect(editor.getByRole("button", { name: "Save position" })).toHaveCount(0);
  await expect(hero).toHaveCSS("background-position", "50% 8%");
  await expectFits(band.page);

  await page.goto("/?booking=" + id);
  const desk = page.getByRole("main").locator(".booking-dashboard").filter({ hasText: show.act });
  await expect(desk.locator(".today-stage > .band-picture")).toHaveAttribute("data-photo", "true");
  // The glass panel shows its own copy of the same picture, also after the picture changes.
  const copy = desk.locator(".stage-panel[data-refracting] .band-picture");
  await expect(copy).toHaveAttribute("data-photo", "true");
  await expect(copy).toHaveCSS("background-position", "50% 8%");
  await desk.getByLabel("More booking actions").click();
  await desk.getByRole("button", { name: "Band picture" }).click();
  // The picture has a card of its own under the others, so it never stretches them.
  await expect(desk.getByRole("img", { name: "The band’s picture" })).toBeVisible();
  const next = (await desk.locator(".dash-next").boundingBox())!, card = (await desk.locator(".dash-wide").boundingBox())!;
  expect(card.y).toBeGreaterThanOrEqual(next.y + next.height);
  expect(next.height).toBeLessThan(360);
  await expectFits(page);
  // A tap on the picture moves the point. Undo puts it back.
  const point = desk.getByRole("button", { name: /^Point to keep in view/ });
  await desk.getByRole("img", { name: "The band’s picture" }).click({ position: { x: 5, y: 5 } });
  await expect(point).not.toHaveAccessibleName(/50% from the left, 20% from the top/);
  await desk.getByRole("button", { name: "Undo" }).click();
  await expect(point).toHaveAccessibleName(/50% from the left, 20% from the top/);
  page.once("dialog", (question) => void question.accept());
  await desk.getByRole("button", { name: "Remove" }).click();
  await expect(desk.locator(".today-stage > .band-picture")).not.toHaveAttribute("data-photo");
  await expect(copy).not.toHaveAttribute("data-photo");
  await band.page.reload();
  await expect(hero).not.toHaveAttribute("data-photo");
  expect(trouble).toEqual([]);
  expect(problems).toEqual([]);
  await band.close();
});
