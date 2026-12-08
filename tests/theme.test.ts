import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  changedContrastWarnings,
  colorFor,
  contrast,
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

test("show palette uses black canvas, charcoal cards and readable green actions", () => {
  const css = ["style", "interface", "running-order", "theme-studio", "bento"]
    .map((file) => readFileSync(new URL(`../app/${file}.css`, import.meta.url), "utf8"))
    .join("\n");
  const browser = readFileSync(new URL("../components/ViewportTheme.tsx", import.meta.url), "utf8");
  for (const [key] of themeColors) assert.match(css + browser, new RegExp(`--sb-${key}\\b`));
  assert.equal(colorFor({}, "canvas", "venue"), "#000000");
  assert.equal(colorFor({}, "canvas", "public"), "#000000");
  for (const scope of ["venue", "public"] as const) {
    assert.equal(colorFor({ canvas: "#123456" }, "chrome", scope), "#123456");
    assert.equal(colorFor({ canvas: "#123456" }, "canvas", scope), "#123456");
    assert.equal(colorFor({}, "panel", scope), "#18171c");
    assert.equal(colorFor({}, "poster", scope), "#d6fd3e");
    for (const [ink, background] of [
      ["canvas-text", "canvas"], ["text", "panel"], ["muted", "panel"],
      ["accent", "selected"], ["action-text", "accent"], ["poster-art", "poster"],
      ["detail-text", "detail"], ["danger", "error-panel"], ["success", "success-panel"],
    ] as const) {
      assert.ok(contrast(colorFor({}, ink, scope), colorFor({}, background, scope)) >= 4.5);
    }
  }
});

test("the contrast checks catch disappearing labels without changing defaults", () => {
  assert.deepEqual(changedContrastWarnings({}), []);
  assert.deepEqual(criticalContrastWarnings({}), []);
  assert.ok(changedContrastWarnings({ detail: "#171717" }).includes("Performance header"));
  assert.ok(criticalContrastWarnings({ accent: "#101010" }).includes("Primary button label"));
  assert.ok(criticalContrastWarnings({ "canvas-text": "#251e2f" }).includes("Main text on page"));
});
