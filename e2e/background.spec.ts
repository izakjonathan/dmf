import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { expectFits, watch } from "./stagebook";

test("More gives the pages the venue's own background, keeps it after a reload and takes it away again", async ({ page }) => {
  const problems = watch(page);
  await page.addInitScript(() => localStorage.setItem("stagebook-scheme", "dark"));
  await page.goto("/");
  const shown = () => page.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage);
  expect(await shown()).toContain("/backgrounds/dark-");
  const phone = page.viewportSize()!.width < page.viewportSize()!.height, place = phone ? "Dark, phone" : "Dark, computer";
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("button", { name: "Background" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Background" });
  await expect(dialog.getByRole("listitem")).toHaveCount(4);
  await expectFits(page);

  const choose = async (file: { name: string; mimeType: string; buffer: Buffer }, button: string) => {
    const chooser = page.waitForEvent("filechooser");
    await dialog.getByRole("button", { name: `${button}: ${place}` }).click();
    await (await chooser).setFiles(file);
  };
  await choose({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") }, "Upload");
  await expect(dialog.getByRole("alert")).toContainText("can’t be opened");
  const buffer = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#402050" } }).jpeg().toBuffer();
  await choose({ name: "stage.jpg", mimeType: "image/jpeg", buffer }, "Upload");
  await expect(dialog.getByRole("button", { name: `Replace: ${place}` })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Replace/ })).toHaveCount(1);
  await expect.poll(shown).toContain("/api/band-picture/");
  await page.reload();
  await expect.poll(shown).toContain("/api/band-picture/");

  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByRole("button", { name: "Background" }).first().click();
  page.once("dialog", (question) => void question.accept());
  await dialog.getByRole("button", { name: `Remove: ${place}` }).click();
  await expect(dialog.getByRole("button", { name: `Upload: ${place}` })).toBeVisible();
  await expect.poll(shown).toContain("/backgrounds/dark-");
  expect(problems).toEqual([]);
});
