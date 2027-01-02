import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { BandPhotoError, readBandPhoto } from "../lib/band-photo.ts";
import { backgroundScript, type Backgrounds } from "../lib/background-choice.ts";
import { setBackground } from "../lib/background-picture.ts";
import { contrast, type Rgb } from "../lib/glass-ink.ts";

process.env.STAGEBOOK_DEMO = "1";
const picture = (background: string, width = 1200, height = 800) => sharp({ create: { width, height, channels: 3, background } });
const base64 = async (image: ReturnType<typeof sharp>) => (await image.toBuffer()).toString("base64");
const saved = async (name: string) => Buffer.from(await new Response(await readBandPhoto(name)).arrayBuffer());
const colour = async (name: string) => (await sharp(await saved(name)).stats()).channels.map(({ mean }) => Math.round(mean)) as unknown as Rgb;

test("a picture that is too bright or too dark is changed just enough for the text", async () => {
  const state: { backgrounds?: Backgrounds } = {};
  const white = await base64(picture("#ffffff").png()), black = await base64(picture("#000000").png());
  await setBackground(state, { slot: "dark-wide", image: white });
  await setBackground(state, { slot: "light-wide", image: black });
  const dark = await colour(state.backgrounds!["dark-wide"]!), light = await colour(state.backgrounds!["light-wide"]!);
  assert.ok(contrast(dark, [242, 244, 250]) >= 4.5 && contrast(dark, [242, 244, 250]) < 6, String(dark));
  assert.ok(contrast(light, [16, 19, 27]) >= 4.5 && contrast(light, [16, 19, 27]) < 6, String(light));
  // One that already fits keeps its own colours, and a grey file works like any other.
  await setBackground(state, { slot: "dark-tall", image: await base64(picture("#203050").jpeg({ quality: 100 })) });
  (await colour(state.backgrounds!["dark-tall"]!)).forEach((value, i) => assert.ok(Math.abs(value - [32, 48, 80][i]) <= 2));
  await setBackground(state, { slot: "light-tall", image: await base64(picture("#d0d0d0").greyscale().png()) });
  (await colour(state.backgrounds!["light-tall"]!)).forEach((value) => assert.ok(Math.abs(value - 208) <= 2));
});

test("each place has its own picture, made smaller and without hidden details, and removing one leaves the others", async () => {
  const state: { backgrounds?: Backgrounds } = {};
  const image = await base64(picture("#304060", 4000, 2000).jpeg().withExif({ IFD0: { Artist: "Hidden Name" } }));
  assert.equal(await setBackground(state, { slot: "dark-wide", image }), undefined);
  await setBackground(state, { slot: "dark-tall", image });
  const { "dark-wide": wide, "dark-tall": tall } = state.backgrounds!;
  assert.notEqual(wide, tall);
  const file = await saved(wide!), { format, width, height } = await sharp(file).metadata();
  assert.deepEqual([format, width, height, file.includes("Hidden Name")], ["jpeg", 2880, 1440, false]);
  assert.equal(await setBackground(state, { slot: "dark-wide", image }), undefined);
  assert.equal(await setBackground(state, { slot: "dark-wide", image: null }), wide);
  assert.deepEqual(state.backgrounds, { "dark-tall": tall });
});

test("anything else is refused and changes nothing", async () => {
  const state: { backgrounds?: Backgrounds } = {};
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"/>').toString("base64");
  for (const image of [svg, await base64(picture("#304060", 500, 900).png())]) await assert.rejects(setBackground(state, { slot: "dark-wide", image }), BandPhotoError);
  await assert.rejects(setBackground(state, { slot: "elsewhere", image: null }));
  assert.equal(state.backgrounds, undefined);
});

test("the script before the page paints only uses names of pictures", () => {
  const set: Record<string, string> = {};
  const style = { setProperty: (name: string, value: string) => { set[name] = value; }, removeProperty: (name: string) => { delete set[name]; } };
  const name = "ab".repeat(16), dataset: Record<string, string> = {};
  new Function("document", "localStorage", backgroundScript)({ documentElement: { style, dataset } },
    { getItem: () => JSON.stringify({ "light-wide": name, "dark-wide": 'x") red; } body{', other: name }) });
  assert.deepEqual(set, { "--bg-light-wide": `url("/api/band-picture/${name}") center / cover` });
  assert.deepEqual(dataset, { ownBackground: "light" });
});
