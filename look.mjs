import { chromium, webkit, devices } from "@playwright/test";
const safari = process.env.ENGINE === "webkit", o = "http://localhost:3111";
const say = (t) => console.log(safari ? "::notice title=look::" + t : t);
const b = await (safari ? webkit.launch() : chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH }));
const { defaultBrowserType, ...iphone } = devices["iPhone 15"];
for (const plain of [false, true]) {
  const c = await b.newContext({ ...iphone, viewport: { width: 390, height: 780 }, deviceScaleFactor: 2 });
  await c.addInitScript(() => { localStorage.setItem("stagebook-scheme", "light");
    window.rec = (ms, f) => new Promise((done) => { const out = [], t0 = performance.now(); const tick = () => { const t = performance.now() - t0; out.push([Math.round(t), f()]); if (t < ms) requestAnimationFrame(tick); else done(out); }; requestAnimationFrame(tick); }); });
  const p = await c.newPage(); p.on("pageerror", (e) => say("error " + e.message));
  await p.goto(o + "/?view=bookings"); await p.waitForLoadState("networkidle");
  if (plain) await p.addStyleTag({ content: ".glass-lens{display:none!important}" });
  const lens = await p.evaluate(() => rec(2000, () => [...document.querySelectorAll(".glass-lens")].map((l) => (l.hasAttribute("data-on") ? 1 : 0) + (l.hasAttribute("data-moving") ? "m" : "")).join(",")));
  say(`${plain ? "no lens" : "lens"} idle frames ${lens.length} in 2s; states ${lens.filter((x, i) => !i || x[1] !== lens[i - 1][1]).map((x) => x.join(":")).join(" ")}; animations ${await p.evaluate(() => document.querySelector("main").getAnimations({ subtree: true }).map((a) => (a.animationName || a.transitionProperty) + a.playState).join())}`);
  const run = (click, f) => p.evaluate(([click, f]) => { const go = [...document.querySelectorAll(click)].find((e) => !e.closest(".glass-lens")); const fn = new Function("return " + f); const r = rec(1600, fn); go.click(); return r; }, [click, f]);
  const brief = (r) => `${r.length} frames, longest gap ${Math.max(...r.map((x, i) => i ? x[0] - r[i - 1][0] : 0))}ms: ` + r.filter((_, i) => i % Math.ceil(r.length / 14) === 0).map((x) => x.join("=")).join(" ");
  say(`${plain ? "no lens" : "lens"} new booking ${brief(await run(".calm-new", "Math.round(document.querySelector('dialog[open]')?.getBoundingClientRect().top ?? -1)"))}`);
  await p.locator("dialog[open] .calm-close").click(); await p.waitForTimeout(900);
  say(`${plain ? "no lens" : "lens"} page ${brief(await run(".control-tabbar button:nth-of-type(4)", "+getComputedStyle(document.querySelector('main .content')).opacity"))}`);
  await c.close();
}
await b.close();
