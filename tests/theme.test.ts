import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  changedContrastWarnings,
  colorFor,
  contrast,
  defaultPaletteCss,
  criticalContrastWarnings,
  paletteCss,
  paletteSchema,
  publishSchema,
  themeColors,
} from "../lib/theme.ts";

test("the published palette accepts only known tokens and hex values", () => {
  assert.deepEqual(paletteSchema.parse({ canvas: "#AABBCC" }), { canvas: "#aabbcc" });
  assert.equal(paletteSchema.safeParse({ invalid: "#ffffff" }).success, false);
  assert.equal(paletteSchema.safeParse({ canvas: "#fff;}body{display:none" }).success, false);
  assert.equal(publishSchema.safeParse({ palette: {}, revision: null, user: "private" }).success, false);
  assert.equal(paletteCss({ canvas: "#112233", text: "#aabbcc" }), ":root{--sb-canvas:#112233;--sb-text:#aabbcc;}\n");
  assert.equal(paletteCss({}), ":root{}\n");
});

test("light and dark defaults drive real color tokens across every route", () => {
  const css = ["style", "interface", "running-order", "theme-studio"]
    .map((file) => readFileSync(new URL(`../app/${file}.css`, import.meta.url), "utf8"))
    .join("\n");
  const browser = readFileSync(new URL("../components/ViewportTheme.tsx", import.meta.url), "utf8");
  for (const [key] of themeColors) assert.match(css + browser, new RegExp(`--sb-${key}\\b`));
  assert.equal(colorFor({}, "canvas", "light"), "#f4f4f4");
  assert.equal(colorFor({}, "canvas", "dark"), "#111111");
  assert.match(defaultPaletteCss(), /^:root\{--sw-canvas:#f4f4f4;/);
  assert.match(defaultPaletteCss(), /:root\[data-color-mode="dark"\]\{--sw-canvas:#111111;/);
  for (const scope of ["light", "dark"] as const) {
    for (const [ink, paper] of [
      ["text", "canvas"], ["muted", "canvas"], ["accent", "selected"],
      ["action-text", "accent"], ["poster-text", "poster"],
    ] as const) assert.ok(contrast(colorFor({}, ink, scope), colorFor({}, paper, scope)) >= 4.5);
    assert.equal(colorFor({ canvas: "#123456" }, "chrome", scope), "#123456");
    assert.equal(colorFor({ canvas: "#123456" }, "canvas", scope), "#123456");
  }
});

test("the contrast checks catch disappearing labels without changing defaults", () => {
  assert.deepEqual(changedContrastWarnings({}), []);
  assert.deepEqual(criticalContrastWarnings({}), []);
  assert.ok(changedContrastWarnings({ detail: "#111111" }).includes("Performance header"));
  assert.ok(criticalContrastWarnings({ accent: "#111111" }).includes("Primary button label"));
  assert.ok(criticalContrastWarnings({ text: "#111111" }).includes("Main text on page"));
});
