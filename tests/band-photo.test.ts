import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { BandPhotoError, deleteBandPhotos, readBandPhoto, setBandPhoto } from "../lib/band-photo.ts";

process.env.STAGEBOOK_DEMO = "1";
const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#806040" } });
const base64 = async (image: ReturnType<typeof sharp>) => (await image.toBuffer()).toString("base64");
const booking = (): { id: string; photo?: string; photoFocus?: { x: number; y: number } } => ({ id: crypto.randomUUID() });
const saved = async (name: string) => Buffer.from(await new Response(await readBandPhoto(name)).arrayBuffer());

test("an upload is turned upright, made smaller and loses its hidden details", async () => {
  const band = booking();
  const image = await base64(picture(3000, 2000).jpeg().withExif({ IFD0: { Artist: "Hidden Name" }, IFD3: { GPSLatitude: "55/1 41/1 0/1" } }).withMetadata({ orientation: 6 }));
  assert.equal(await setBandPhoto(band, { image }), undefined);
  assert.match(band.photo!, /^[a-f0-9]{32}$/);
  const file = await saved(band.photo!), info = await sharp(file).metadata();
  assert.deepEqual([info.format, info.width, info.height, info.orientation, info.exif], ["jpeg", 1067, 1600, undefined, undefined]);
  assert.ok(!file.includes("Hidden Name"));
  const wide = await sharp(await saved(band.photo! + "-wide")).metadata();
  assert.deepEqual([wide.width, wide.height], [1200, 420]);
});

test("the same picture keeps its name, a new one hands back the old, and removing goes back to the gradient", async () => {
  const band = booking(), first = await base64(picture(600, 400).png());
  await setBandPhoto(band, { image: first });
  const name = band.photo!;
  assert.equal(await setBandPhoto(band, { image: first }), undefined);
  assert.equal(band.photo, name);
  const other = booking();
  await setBandPhoto(other, { image: first });
  assert.notEqual(other.photo, name);
  assert.equal(await setBandPhoto(band, { image: await base64(picture(500, 500).webp()) }), name);
  await deleteBandPhotos([name, undefined]);
  assert.equal(await readBandPhoto(name), undefined);
  const last = band.photo;
  assert.equal(await setBandPhoto(band, { image: null }), last);
  assert.equal(Object.hasOwn(band, "photo"), false);
});

test("anything that is not a usable picture is refused and changes nothing", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"><script>alert(1)</script></svg>').toString("base64");
  for (const image of [svg, Buffer.from("<html>").toString("base64"), await base64(picture(200, 900).png()), (await base64(picture(900, 900).jpeg())).slice(0, 400)]) {
    const band = booking();
    await assert.rejects(setBandPhoto(band, { image }), BandPhotoError);
    assert.equal(band.photo, undefined);
  }
  for (const image of ["", "not base64!", 5, undefined]) await assert.rejects(setBandPhoto(booking(), { image }));
  delete process.env.STAGEBOOK_DEMO;
  await assert.rejects(setBandPhoto(booking(), { image: await base64(picture(600, 400).png()) }), /can’t be saved here/);
  process.env.STAGEBOOK_DEMO = "1";
});

test("the chosen point moves the cut-out for emails, and a new picture starts without one", async () => {
  // Red on top, blue below, in a tall picture
  const tall = picture(600, 900).composite([
    { input: { create: { width: 600, height: 450, channels: 3, background: "#ff0000" } }, top: 0, left: 0 },
    { input: { create: { width: 600, height: 450, channels: 3, background: "#0000ff" } }, top: 450, left: 0 },
  ]).png();
  const band = booking();
  await assert.rejects(setBandPhoto(band, { focus: { x: 50, y: 0 } }), BandPhotoError);
  await setBandPhoto(band, { image: await base64(tall) });
  const name = band.photo!;
  const colour = async () => (await sharp(await saved(name + "-wide")).stats()).dominant;
  assert.equal(await setBandPhoto(band, { focus: { x: 50, y: 0 } }), undefined);
  assert.ok((await colour()).r > 200);
  await setBandPhoto(band, { focus: { x: 50, y: 100 } });
  assert.ok((await colour()).b > 200);
  const { width, height } = await sharp(await saved(name + "-wide")).metadata();
  assert.deepEqual([width, height, band.photo, band.photoFocus], [1200, 420, name, { x: 50, y: 100 }]);
  for (const focus of [{ x: 101, y: 0 }, { x: 1.5, y: 0 }, { x: "1", y: 0 }, null]) await assert.rejects(setBandPhoto(band, { focus }));
  await setBandPhoto(band, { image: await base64(picture(600, 400).png()) });
  assert.equal(Object.hasOwn(band, "photoFocus"), false);
});
