import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import test from "node:test";
import { bandGradient, bandGradientPixels, bandSeed } from "../lib/band-gradient.ts";
import { bandGradientPng } from "../lib/band-gradient-png.ts";

const ids = Array.from({ length: 200 }, () => crypto.randomUUID());

test("a band keeps its gradient, and bands do not share one", () => {
  assert.equal(bandGradient(bandSeed(ids[0])), bandGradient(bandSeed(ids[0])));
  assert.equal(new Set(ids.slice(0, 40).map(id => bandGradient(bandSeed(id)))).size, 40);
  for (const id of ids) {
    assert.match(bandSeed(id), /^[a-f0-9]{8}$/);
    assert.ok(!id.includes(bandSeed(id)));
  }
});

test("every gradient has colour and contrast in it", () => {
  for (const id of ids) {
    const { pixels } = bandGradientPixels(bandSeed(id), { width: 32, height: 20 });
    const light = [], warm = [];
    for (let at = 0; at < pixels.length; at += 3) { light.push(pixels[at] + pixels[at + 1] + pixels[at + 2]); warm.push(pixels[at] - pixels[at + 2]); }
    assert.ok(Math.max(...light) - Math.min(...light) > 150, id);
    assert.ok(Math.max(...warm) > 90, id);
  }
});

test("the picture for emails is a valid PNG of the same gradient", () => {
  const size = { width: 60, height: 21 };
  const png = Buffer.from(bandGradientPng("0123abcd", size));
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [60, 21]);
  const start = png.indexOf("IDAT") + 4;
  const rows = inflateSync(png.subarray(start, start + png.readUInt32BE(start - 8)));
  assert.equal(rows.length, (60 * 3 + 1) * 21);
  assert.deepEqual([...rows.subarray(1, 181)], [...bandGradientPixels("0123abcd", size).pixels.subarray(0, 180)]);
});
