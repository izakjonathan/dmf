import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  changedContrastWarnings,
  colorFor,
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

test("defaults preserve the two designs and every color has an actual use", () => {
  const css = ["style", "interface", "running-order", "theme-studio"]
    .map((file) => readFileSync(new URL(`../app/${file}.css`, import.meta.url), "utf8"))
    .join("\n");
  const browser = readFileSync(new URL("../components/ViewportTheme.tsx", import.meta.url), "utf8");
  for (const [key] of themeColors) assert.match(css + browser, new RegExp(`--sb-${key}\\b`));
  assert.equal(colorFor({}, "canvas", "venue"), "#251e2f");
  assert.equal(colorFor({}, "canvas", "public"), "#21113e");
  for (const scope of ["venue", "public"] as const) {
    assert.equal(colorFor({ canvas: "#123456" }, "chrome", scope), "#123456");
    assert.equal(colorFor({ canvas: "#123456" }, "canvas", scope), "#123456");
  }
});

test("the contrast checks catch disappearing labels without changing defaults", () => {
  assert.deepEqual(changedContrastWarnings({}), []);
  assert.deepEqual(criticalContrastWarnings({}), []);
  assert.ok(changedContrastWarnings({ detail: "#3e2852" }).includes("Performance header"));
  assert.ok(criticalContrastWarnings({ accent: "#382135" }).includes("Primary button label"));
  assert.ok(criticalContrastWarnings({ text: "#251e2f" }).includes("Main text on page"));
});
