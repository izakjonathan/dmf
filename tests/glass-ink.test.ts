import assert from "node:assert/strict";
import test from "node:test";
import { blend, clearest, contrast, glassInk, materials, type Rgb } from "../lib/glass-ink.ts";

const white: Rgb = [255, 255, 255], black: Rgb = [0, 0, 0], ink: Rgb = [16, 19, 27];

test("a light picture keeps the approved clear glass", () => {
  assert.deepEqual(glassInk([[200, 210, 220]]), { light: clearest.light, dark: glassInk([[200, 210, 220]]).dark });
  assert.deepEqual(glassInk([]), clearest);
});

test("a dark picture gets light text on the same clear glass", () => {
  const fit = glassInk([black, [10, 10, 12]]);
  assert.equal(fit.light, clearest.light);
  assert.equal(fit.lightText, "clear");
  assert.equal(fit.dark, clearest.dark);
});

test("text stays readable over every mix of dark and bright", () => {
  for (let low = 0; low <= 255; low += 15) for (let high = low; high <= 255; high += 15) {
    const colours: Rgb[] = [[low, low, low], [high, high, high]];
    const { light, dark, lightText } = glassInk(colours);
    assert.ok(dark >= clearest.dark && light >= clearest.light);
    for (const colour of colours) {
      const glass = blend(colour, lightText === "dark" ? ink : white, light / 100);
      assert.ok(contrast(glass, lightText ? [242, 244, 250] : ink) >= 4.5, `${low}-${high}`);
      assert.ok(contrast(blend(colour, [23, 27, 39], dark / 100), [242, 244, 250]) >= 4.5, `dark ${low}-${high}`);
    }
  }
});

test("each glass in More starts at its own tint and stays readable over white and black", () => {
  for (const [glass, { light, dark, night }] of Object.entries(materials) as [keyof typeof materials, (typeof materials)["smoke"]][]) {
    assert.deepEqual(glassInk([], glass), { light, dark });
    const fit = glassInk([white], glass);
    assert.equal(fit.light, light);
    assert.ok(contrast(blend(white, night, fit.dark / 100), [242, 244, 250]) >= 4.5, glass);
    assert.equal(glassInk([black], glass).dark, dark);
  }
});
