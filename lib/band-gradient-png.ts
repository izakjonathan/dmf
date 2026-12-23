import { crc32, deflateSync } from "node:zlib";
import { bandGradientPixels } from "./band-gradient.ts";

function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4), check = Buffer.alloc(4);
  length.writeUInt32BE(data.length); check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

/** The same gradient as a PNG, because email programs do not show pictures that are part of the message. */
export function bandGradientPng(seed: string, size: { width: number; height: number }) {
  const { width, height, pixels } = bandGradientPixels(seed, size);
  const line = width * 3;
  const rows = Buffer.alloc((line + 1) * height);
  for (let row = 0; row < height; row++) {
    const from = row * line, to = row * (line + 1);
    // Each row is stored as the difference from the row above, which is close to nothing in a gradient.
    rows[to] = 2;
    for (let index = 0; index < line; index++) rows[to + 1 + index] = pixels[from + index] - (row ? pixels[from - line + index] : 0);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", new Uint8Array())]));
}
