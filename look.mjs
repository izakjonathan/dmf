import { chromium, webkit, devices } from "@playwright/test";
import sharp from "sharp";
const safari = process.env.ENGINE === "webkit", o = "http://localhost:3111";
const say = (t) => console.log(safari ? "::notice title=look::" + t : t);
const b = await (safari ? webkit.launch() : chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH }));
const { defaultBrowserType, ...iphone } = devices["iPhone 15"];
async function dark(png, clip) { const { data, info } = await sharp(png).greyscale().raw().toBuffer({ resolveWithObject: true }); const k = info.width / 390;
  let n = 0, sx = 0, sy = 0; for (let y = Math.round(clip.y * k); y < Math.round((clip.y + clip.height) * k); y++) for (let x = Math.round(clip.x * k); x < Math.round((clip.x + clip.width) * k); x++) { const v = 1 - data[(y * info.width + x) * info.channels] / 255; if (v > 0.35) { n += v; sx += v * x; sy += v * y; } }
  return n ? `${(sx / n / k).toFixed(1)},${(sy / n / k).toFixed(1)} mass ${Math.round(n / k / k)}` : "nothing"; }
for (const zoom of [1]) {
  const c = await b.newContext({ ...iphone, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  await c.addInitScript((z) => { localStorage.setItem("stagebook-scheme", "light"); if (z !== 1) document.addEventListener("DOMContentLoaded", () => { document.documentElement.style.zoom = z; }); }, zoom);
  const p = await c.newPage(); p.on("pageerror", (e) => say("error " + e.message));
  for (const bar of [".calm-bar", ".control-tabbar"]) {
    await p.goto(o + "/?view=payments"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(600);
    await p.addStyleTag({ content: `${bar} > :not(.glass-lens){visibility:hidden!important} ${bar} .glass-tint, ${bar} .glass-rim{opacity:0!important} .content{padding-bottom:3000px!important}` });
    // Only a black bar on an empty page, then scrolled under the glass in several steps.
    await p.evaluate(() => { const m = document.querySelector("main"); [...m.children].forEach((e) => { if (!e.matches(".content")) e.style.visibility = "hidden"; else [...e.children].forEach((k) => { k.style.visibility = "hidden"; }); }); const d = document.createElement("div"); d.id = "mark"; d.style.cssText = "width:120px;height:12px;background:#000;margin:700px 0 0 90px"; m.querySelector(".content").append(d); });
    const need = await p.evaluate((s) => { const g = document.querySelector(s).getBoundingClientRect(), k = document.getElementById("mark").getBoundingClientRect(); return k.top + k.height / 2 - g.top - g.height / 2; }, bar);
    const z = zoom; for (const part of [0.3, 0.6, 0.9, 1]) { await p.evaluate((v) => window.scrollTo(0, v), need * part); await p.waitForTimeout(150); }
    await p.waitForTimeout(900);
    const clip = await p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + 4, y: r.y + 4, width: r.width - 8, height: r.height - 8 }; }, bar);
    const l = await p.evaluate((s) => { const n = document.querySelector(s + " .glass-lens"); return [n.hasAttribute("data-on"), n.hasAttribute("data-moving"), getComputedStyle(n.querySelector(".glass-sample")).opacity].join("/"); }, bar);
    const f = p.viewportSize().width / 390;
    const bent = await dark(await p.screenshot(), clip);
    await p.addStyleTag({ content: `${bar},${bar} *{visibility:hidden!important}` }); await p.waitForTimeout(200);
    say(`zoom ${zoom} ${bar} on/moving/opacity ${l} bent ${bent} real ${await dark(await p.screenshot(), clip)}`);
  }
  await p.goto(o + "/?view=bookings"); await p.waitForLoadState("networkidle"); await p.locator(".calm-new").click(); await p.waitForTimeout(900);
  const d = p.getByRole("dialog", { name: "New booking" });
  say(`zoom ${zoom} new booking ${JSON.stringify(await d.evaluate((n) => { const r = n.getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }))}`);
  if (zoom === 1) {
    await d.getByLabel("Act name").fill("Test act"); await d.getByRole("button", { name: "OK" }).click(); await d.getByLabel("Show date").fill("2027-01-20"); await d.getByRole("button", { name: "OK" }).click(); await p.waitForTimeout(500);
    await d.getByLabel("Start").fill("20:00"); await d.getByLabel("End").fill("21:00"); await p.waitForTimeout(500);
    const r = await d.getByLabel("End").boundingBox(); say(`time field centre ${(r.y + r.height / 2).toFixed(1)} text ${await dark(await p.screenshot(), { x: r.x + 6, y: r.y + 6, width: 120, height: r.height - 12 })}`);
  }
  await c.close();
}
await b.close();
