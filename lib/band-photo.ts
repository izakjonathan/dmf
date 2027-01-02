import { createHash } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import sharp from "sharp";
import { z } from "zod";
import type { Booking } from "./bookings.ts";
import { photoPosition } from "./band-gradient.ts";
import { demoEnabled, publicTestEnabled } from "./demo-store.ts";

/**
 * A picture the band or the venue uploads for one booking. It is always drawn again on the server: turned the right
 * way up, made smaller, and saved as a plain JPEG, so nothing hidden in the file (a location, a script) is kept.
 */
export class BandPhotoError extends Error {}

/** A picture sent as base64. */
export const pictureBase64 = z.string().min(1).max(4_200_000).regex(/^[A-Za-z0-9+/]+={0,2}$/, "This file is not a picture.");
const percent = z.number().int().min(0).max(100);
/** The picture as base64, null to go back to the gradient, or the point of the saved picture to keep in view. */
export const bandPhotoInput = z.union([z.strictObject({ focus: z.strictObject({ x: percent, y: percent }) }), z.strictObject({ image: pictureBase64.nullable() })]);

/** The whole picture, and a wide cut-out for emails. */
const kinds = ["", "-wide"] as const;
const path = (name: string) => "pictures/" + name + ".jpg";

const memory = globalThis as typeof globalThis & { stagebookPhotos?: Map<string, Uint8Array> };
const inMemory = () => demoEnabled() && !publicTestEnabled();
const files = () => (memory.stagebookPhotos ??= new Map());

const wide = { width: 1200, height: 420 };
/** The cut-out for emails around the chosen point, placed the way the pages place it. */
async function cutWide(file: Uint8Array, focus: { x: number; y: number }) {
  const { x, y } = photoPosition(focus);
  const { width, height } = await sharp(file).metadata();
  const scale = Math.max(wide.width / width, wide.height / height);
  const size = { width: Math.max(wide.width, Math.round(width * scale)), height: Math.max(wide.height, Math.round(height * scale)) };
  return sharp(file).resize({ ...size, fit: "fill" })
    .extract({ ...wide, left: Math.round((size.width - wide.width) * x / 100), top: Math.round((size.height - wide.height) * y / 100) })
    .jpeg({ quality: 78, mozjpeg: true }).toBuffer();
}

export const canStorePictures = () => inMemory() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
export const storePicture = (name: string, file: Uint8Array) => inMemory() ? files().set(name, file)
  : put(path(name), Buffer.from(file), { access: "private", contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true,
    abortSignal: AbortSignal.timeout(15_000) });

async function prepare(file: Buffer) {
  try {
    const source = sharp(file, { limitInputPixels: 60_000_000 });
    const { format, width = 0, height = 0 } = await source.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new BandPhotoError("Choose a JPG, PNG or WebP picture.");
    if (Math.min(width, height) < 300) throw new BandPhotoError("This picture is too small. Choose one of at least 300 by 300 pixels.");
    const upright = source.rotate().flatten({ background: "#ffffff" });
    return await Promise.all([
      upright.clone().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer(),
      upright.clone().resize({ ...wide, fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 78, mozjpeg: true }).toBuffer(),
    ]);
  } catch (error) {
    if (error instanceof BandPhotoError) throw error;
    throw new BandPhotoError("This picture can’t be opened. Try another JPG or PNG.");
  }
}

/**
 * Stores the new picture and points the booking at it. The name follows from the content, so running this again after
 * a save conflict leaves nothing behind. A new point only moves the cut-out. Returns the picture that is no longer used, to delete once the booking is saved.
 */
export async function setBandPhoto(booking: Pick<Booking, "id" | "photo" | "photoFocus">, input: unknown) {
  const change = bandPhotoInput.parse(input);
  const previous = booking.photo;
  if ("focus" in change) {
    const saved = previous && await readBandPhoto(previous);
    if (!saved) throw new BandPhotoError("Add a picture first.");
    await storePicture(previous + "-wide", await cutWide(new Uint8Array(await new Response(saved).arrayBuffer()), change.focus));
    booking.photoFocus = change.focus;
    return undefined;
  }
  const { image } = change;
  if (image === null) {
    delete booking.photo;
    delete booking.photoFocus;
    return previous;
  }
  if (!canStorePictures()) throw new BandPhotoError("Pictures can’t be saved here yet.");
  const file = Buffer.from(image, "base64");
  const name = createHash("sha256").update(booking.id).update(file).digest("hex").slice(0, 32);
  const versions = await prepare(file);
  await Promise.all(kinds.map((kind, index) => storePicture(name + kind, versions[index])));
  booking.photo = name;
  delete booking.photoFocus;
  return previous === name ? undefined : previous;
}

export async function deleteBandPhotos(names: (string | undefined)[]) {
  const unused = names.filter((name) => name !== undefined).flatMap((name) => kinds.map((kind) => name + kind));
  if (!unused.length) return;
  if (inMemory()) for (const name of unused) files().delete(name);
  else if (process.env.BLOB_READ_WRITE_TOKEN) await del(unused.map(path), { abortSignal: AbortSignal.timeout(10_000) });
}

export async function readBandPhoto(name: string): Promise<BodyInit | undefined> {
  if (inMemory()) {
    const file = files().get(name);
    return file && new Uint8Array(file);
  }
  if (!process.env.BLOB_READ_WRITE_TOKEN) return undefined;
  const saved = await get(path(name), { access: "private", abortSignal: AbortSignal.timeout(10_000) });
  return saved?.statusCode === 200 ? saved.stream : undefined;
}
