/**
 * Draws a web address as a code to scan (a QR code, ISO 18004): up to 213 bytes, at the level that still reads
 * with 15% of it hidden. Made here, so a private link is never sent to another service.
 */
// For sizes 1 to 10: all codewords, error-correction codewords in each block, blocks, and where the small squares sit.
const sizes: [number, number, number, number[]][] = [
  [26, 10, 1, []], [44, 16, 1, [6, 18]], [70, 26, 1, [6, 22]], [100, 18, 2, [6, 26]], [134, 24, 2, [6, 30]],
  [172, 16, 4, [6, 34]], [196, 18, 4, [6, 22, 38]], [242, 22, 4, [6, 24, 42]], [292, 22, 5, [6, 26, 46]], [346, 26, 5, [6, 28, 50]],
];

/** Multiplies in the field of 256 numbers that the error correction uses. */
function times(a: number, b: number) {
  let product = 0;
  for (; b; b >>= 1) {
    if (b & 1) product ^= a;
    a = a << 1 ^ (a & 128 ? 0x11d : 0);
  }
  return product;
}

function correction(data: number[], count: number) {
  let divisor = [1];
  for (let index = 0, root = 1; index < count; index++, root = times(root, 2)) {
    const next = [...divisor, 0];
    divisor.forEach((part, at) => { next[at + 1] ^= times(part, root); });
    divisor = next;
  }
  const rest = [...data, ...Array<number>(count).fill(0)];
  for (let index = 0; index < data.length; index++) {
    const factor = rest[index];
    divisor.forEach((part, at) => { rest[index + at] ^= times(part, factor); });
  }
  return rest.slice(data.length);
}

/** Adds the check bits to a size or format number. */
function checked(value: number, bits: number, divisor: number) {
  let rest = value << bits;
  for (let bit = 31 - Math.clz32(rest); bit >= bits; bit--) if (rest >> bit & 1) rest ^= divisor << bit - bits;
  return value << bits | rest;
}

/** Rows of dark (true) and light squares, without the light edge around them. */
export function qrCode(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const version = sizes.findIndex(([all, each, blocks], index) => bytes.length + (index < 9 ? 2 : 3) <= all - each * blocks) + 1;
  if (!version) throw Error("The text is too long for a code.");
  const [all, each, blocks, places] = sizes[version - 1];
  const room = all - each * blocks;

  // The text as bits: its kind, its length, itself, then filling.
  let bits = "0100" + bytes.length.toString(2).padStart(version < 10 ? 8 : 16, "0") + bytes.map((byte) => byte.toString(2).padStart(8, "0")).join("");
  bits = bits.padEnd(Math.min(room * 8, bits.length + 4), "0");
  bits = bits.padEnd(Math.ceil(bits.length / 8) * 8, "0");
  const data = bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2));
  for (let fill = 0xec; data.length < room; fill ^= 0xec ^ 0x11) data.push(fill);

  // Blocks take turns, so a stain on the code hurts each of them a little. The last ones are one longer.
  const short = Math.floor(room / blocks), shorter = blocks - room % blocks;
  const parts = Array.from({ length: blocks }, (_, index) => {
    const from = index * short + Math.max(0, index - shorter);
    return data.slice(from, from + short + (index >= shorter ? 1 : 0));
  });
  const checks = parts.map((part) => correction(part, each));
  const mixed: number[] = [];
  for (let at = 0; at <= short; at++) for (const part of parts) if (at < part.length) mixed.push(part[at]);
  for (let at = 0; at < each; at++) for (const check of checks) mixed.push(check[at]);

  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => Array<boolean | undefined>(size).fill(undefined));
  const set = (x: number, y: number, dark: boolean) => { if (x >= 0 && y >= 0 && x < size && y < size) grid[y][x] = dark; };
  for (let at = 0; at < size; at++) { set(6, at, at % 2 === 0); set(at, 6, at % 2 === 0); }
  for (const [left, top] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const ring = Math.max(Math.abs(x), Math.abs(y));
      set(left + x, top + y, ring !== 2 && ring !== 4);
    }
  const last = places.at(-1);
  for (const cx of places) for (const cy of places) {
    if (cx === 6 && cy === 6 || cx === 6 && cy === last || cx === last && cy === 6) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  // Level M with pattern 0
  const format = checked(0, 10, 0x537) ^ 0x5412;
  for (let bit = 0; bit < 15; bit++) {
    const dark = Boolean(format >> bit & 1);
    if (bit < 8) { set(8, bit < 6 ? bit : bit + 1, dark); set(size - 1 - bit, 8, dark); }
    else { set(bit === 8 ? 7 : 14 - bit, 8, dark); set(8, size - 15 + bit, dark); }
  }
  set(8, size - 8, true);
  if (version >= 7) {
    const number = checked(version, 12, 0x1f25);
    for (let bit = 0; bit < 18; bit++) {
      const near = Math.floor(bit / 3), far = size - 11 + bit % 3, dark = Boolean(number >> bit & 1);
      set(near, far, dark);
      set(far, near, dark);
    }
  }

  // The bits run up and down in strips two wide, from the right, around everything placed above.
  let next = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let step = 0; step < size; step++) for (const x of [right, right - 1]) {
      const y = (right + 1 & 2) === 0 ? size - 1 - step : step;
      if (grid[y][x] !== undefined) continue;
      const bit = (mixed[next >> 3] ?? 0) >> 7 - (next & 7) & 1;
      next++;
      grid[y][x] = Boolean(bit) !== ((x + y) % 2 === 0);
    }
  }
  return grid as boolean[][];
}
