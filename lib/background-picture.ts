import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { BandPhotoError, canStorePictures, pictureBase64, storePicture } from "./band-photo.ts";
import { backgroundSlots, type BackgroundSlot } from "./background-choice.ts";
import { blend, luminance, type Rgb } from "./glass-ink.ts";
import type { Workspace } from "./model.ts";

/** The picture as base64, or null to go back to the built-in one. */
export const backgroundInput = z.strictObject({ slot: z.enum(backgroundSlots), image: pictureBase64.nullable() });

// --calm-bg in light and in dark, and how dark or bright a picture may be for the text on it: 4.5:1 for a title that stands on the picture itself.
const looks = {
  light: { page: [228, 232, 241] as Rgb, readable: (colour: Rgb) => luminance(colour) >= 0.21 },
  dark: { page: [12, 15, 24] as Rgb, readable: (colour: Rgb) => luminance(colour) <= 0.17 },
};
const largest = 2880;

/** Drawn again without anything hidden in the file, and mixed with the page's colour only as far as the text needs. */
async function prepare(file: Buffer, slot: BackgroundSlot) {
  try {
    const source = sharp(file, { limitInputPixels: 60_000_000 });
    const { format, width = 0, height = 0 } = await source.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new BandPhotoError("Choose a JPG, PNG or WebP picture.");
    if (Math.min(width, height) < 600) throw new BandPhotoError("This picture is too small. Choose one of at least 600 by 600 pixels.");
    const { page, readable } = looks[slot.startsWith("dark") ? "dark" : "light"];
    const { data, info } = await source.rotate().flatten({ background: { r: page[0], g: page[1], b: page[2] } })
      .resize({ width: largest, height: largest, fit: "inside", withoutEnlargement: true }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    const raw = { width: info.width, height: info.height, channels: info.channels };
    const small = await sharp(data, { raw }).resize({ width: 64, height: 64, fit: "fill" }).raw().toBuffer();
    const parts: Rgb[] = [];
    for (let i = 0; i < small.length; i += 3) parts.push([small[i], small[i + 1], small[i + 2]]);
    let veil = 0;
    while (veil < 1 && !parts.every((part) => readable(blend(part, page, veil)))) veil += 0.02;
    return await sharp(data, { raw }).linear([1 - veil, 1 - veil, 1 - veil], page.map((value) => value * veil))
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
  } catch (error) {
    if (error instanceof BandPhotoError) throw error;
    throw new BandPhotoError("This picture can’t be opened. Try another JPG or PNG.");
  }
}

/** Stores the picture and points the workspace at it. Returns the one that is no longer used, to delete once the workspace is saved. */
export async function setBackground(state: Pick<Workspace, "backgrounds">, input: unknown) {
  const { slot, image } = backgroundInput.parse(input);
  const previous = state.backgrounds?.[slot];
  if (image === null) {
    delete state.backgrounds?.[slot];
    return previous;
  }
  if (!canStorePictures()) throw new BandPhotoError("Pictures can’t be saved here yet.");
  const file = Buffer.from(image, "base64");
  const name = createHash("sha256").update("background:" + slot).update(file).digest("hex").slice(0, 32);
  await storePicture(name, await prepare(file, slot));
  state.backgrounds = { ...state.backgrounds, [slot]: name };
  return previous === name ? undefined : previous;
}
