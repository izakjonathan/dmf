import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import test from "node:test";
import { bandGradient, bandGradientPixels, bandPicture, bandSeed, photoPosition, readBandPicture } from "../lib/band-gradient.ts";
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
    const light = [], colour = [];
    for (let at = 0; at < pixels.length; at += 3) { light.push(pixels[at] + pixels[at + 1] + pixels[at + 2]); colour.push(Math.max(...pixels.subarray(at, at + 3)) - Math.min(...pixels.subarray(at, at + 3))); }
    // Light against dark, or one colour against another: a gold light can be as bright as its haze.
    const range = (from: number) => { const part = pixels.filter((_, at) => at % 3 === from); return Math.max(...part) - Math.min(...part); };
    assert.ok(Math.max(Math.max(...light) - Math.min(...light), range(0), range(1), range(2)) > 60, id);
    assert.ok(Math.max(...colour) > 90, id);
  }
});

test("bands get different colours, spread evenly", () => {
  const seeds = Array.from({ length: 1000 }, (_, index) => bandSeed(`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`));
  const counts = new Map<string, number>();
  for (const seed of seeds) {
    const { pixels } = bandGradientPixels(seed, { width: 16, height: 10 });
    // The strongest colour in the picture, as one of twelve parts of the colour circle.
    let strongest = 0, part = 0;
    for (let at = 0; at < pixels.length; at += 3) {
      const [red, green, blue] = pixels.subarray(at, at + 3), high = Math.max(red, green, blue), span = high - Math.min(red, green, blue);
      if (span <= strongest) continue;
      strongest = span;
      part = Math.floor(((high === red ? (green - blue) / span + 6 : high === green ? (blue - red) / span + 2 : (red - green) / span + 4) % 6) * 2);
    }
    counts.set(String(part), (counts.get(String(part)) ?? 0) + 1);
  }
  assert.ok(counts.size >= 8, [...counts].join(" "));
  assert.ok(Math.max(...counts.values()) < 350, [...counts].join(" "));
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

test("a band has the same colours at every show, and a booking without a band has its own", () => {
  const show = (id: string, act?: string) => bandPicture({ id, act });
  assert.equal(show("one", "Clara Voss"), show("two", " clara  VOSS "));
  assert.notEqual(show("one", "Clara Voss"), show("one", "Copper Street"));
  assert.notEqual(show("one", ""), show("two", ""));
});

test("a picture carries the point to keep in view, and a gradient has none", () => {
  const photo = "ab".repeat(16), id = "00000000-0000-4000-8000-000000000001";
  assert.deepEqual(readBandPicture(bandPicture({ id })), {});
  assert.deepEqual(readBandPicture(bandPicture({ id, photo })), { photo, focus: undefined });
  assert.deepEqual(readBandPicture(bandPicture({ id, photo, photoFocus: { x: 0, y: 100 } })), { photo, focus: { x: 0, y: 100 } });
});

test("the picture moves towards the chosen point and never past its edge", () => {
  assert.deepEqual(photoPosition({ x: 50, y: 50 }), { x: 50, y: 50 });
  assert.deepEqual(photoPosition({ x: 40, y: 20 }), { x: 36, y: 8 });
  assert.deepEqual(photoPosition({ x: 0, y: 100 }), { x: 0, y: 100 });
});
