import { chromium, webkit, devices } from "@playwright/test";
const safari = process.env.ENGINE === "webkit", o = "http://localhost:3111";
const say = (t) => console.log(safari ? "::notice title=look::" + t : t);
const b = await (safari ? webkit.launch() : chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH }));
const { defaultBrowserType, ...iphone } = devices["iPhone 15"];
const variants = { full: "", "no filter": ".glass-sample{filter:none!important}", clipped: ".glass-sample > span{overflow:hidden!important}", "no rim": ".glass-rim{display:none!important}", "no native": ".glass-native{display:none!important}",
  "no sample": ".glass-sample{display:none!important}", "hidden when moving": ".glass-lens[data-moving] > .glass-sample, .glass-lens[data-moving] > .glass-rim{display:none!important}", "no panels": ".desk-glass,.desk-glass::before{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}", none: ".glass-lens{display:none!important}" };
for (const [name, css] of Object.entries(variants)) {
  const c = await b.newContext({ ...iphone, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  await c.addInitScript((css) => { localStorage.setItem("stagebook-scheme", "light"); document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css; document.head.append(s); });
    window.rec = (ms) => new Promise((done) => { let n = 0, last = performance.now(), gap = 0; const t0 = last; const tick = () => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; n++; if (t - t0 < ms) requestAnimationFrame(tick); else done(`${n}f/${Math.round(gap)}ms`); }; requestAnimationFrame(tick); }); }, css);
  const p = await c.newPage();
  await p.goto(o + "/?view=bookings"); await p.waitForLoadState("networkidle"); await p.waitForTimeout(1500);
  const idle = await p.evaluate(() => rec(1000));
  const scroll = await p.evaluate(async () => { const r = rec(1500); for (let i = 1; i <= 12; i++) { window.scrollTo(0, i * 12); await new Promise((d) => setTimeout(d, 30)); } return r; });
  const open = await p.evaluate(() => { const r = rec(1200); [...document.querySelectorAll(".calm-new")].find((e) => !e.closest(".glass-lens")).click(); return r; });
  say(`${name}: idle ${idle}, scroll and settle ${scroll}, new booking ${open}`);
  await c.close();
}
await b.close();
