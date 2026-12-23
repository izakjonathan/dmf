import { chromium, webkit, devices } from "@playwright/test";
import { mkdirSync } from "node:fs";
const engine = process.env.ENGINE === "webkit" ? webkit : chromium, out = process.env.OUT ?? "look"; mkdirSync(out, { recursive: true });
const o = process.env.ORIGIN ?? "http://localhost:3111";
const b = await engine.launch(engine === chromium ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } : {});
const { defaultBrowserType, ...iphone } = devices["iPhone 15"];
for (const zoom of [1, 0.75]) {
  const c = await b.newContext({ ...iphone, viewport: { width: 390, height: 780 } });
  await c.addInitScript((z) => { localStorage.setItem("stagebook-scheme", "light"); if (z !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.zoom = z; }); }, zoom);
  const p = await c.newPage(); p.on("pageerror", (e) => console.log(e.message));
  const shot = (n) => p.screenshot({ path: `${out}/${zoom}-${n}.png` });
  const scroll = async (y) => { await p.evaluate((v) => window.scrollTo(0, v), y); };
  await p.goto(o + "/?view=payments"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(700);
  await scroll(66); await p.waitForTimeout(30); await shot("pay-moving"); await p.waitForTimeout(900); await shot("pay-still");
  await p.goto(o + "/"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(500); await scroll(150); await p.waitForTimeout(900); await shot("tonight-still");
  await p.goto(o + "/?view=bookings"); await p.waitForLoadState("networkidle"); await scroll(120); await p.waitForTimeout(900); await shot("bookings-still");
  await scroll(0); await p.locator(".calm-new").click(); await p.waitForTimeout(900); await shot("new");
  if (zoom === 1) {
    const d = p.getByRole("dialog", { name: "New booking" });
    console.log("dialog", JSON.stringify(await d.boundingBox()));
    await d.getByLabel("Act name").fill("Test act"); await d.getByRole("button", { name: "OK" }).click();
    await d.getByLabel("Show date").fill("2027-01-20"); await d.getByRole("button", { name: "OK" }).click(); await p.waitForTimeout(500);
    await d.getByLabel("Start").fill("20:00"); await d.getByLabel("End").fill("21:00"); await p.waitForTimeout(400); await shot("time");
    console.log("fields", await d.locator("input").evaluateAll((n) => n.map((i) => getComputedStyle(i).fontSize + " " + getComputedStyle(i).display)));
  }
  await c.close();
}
await b.close();
