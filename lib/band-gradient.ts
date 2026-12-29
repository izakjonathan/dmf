/**
 * A soft, blurred picture for a band that has no picture of its own yet. The same seed always gives the same
 * picture, so a band keeps it on every page. It is drawn small and scaled up by the browser, which keeps it smooth.
 */
const drawn = { width: 128, height: 80 };

type Colour = readonly [number, number, number];
type Stop = readonly [at: number, colour: Colour];
const hex = (value: string): Colour => [0, 2, 4].map((from) => parseInt(value.slice(from, from + 2), 16)) as unknown as Colour;
const ramp = (...stops: [number, string][]): Stop[] => stops.map(([at, colour]) => [at, hex(colour)]);

/** The colours met on the way across the picture: haze, glow, then either a black shadow or more haze. */
const palettes = {
  /** A fold of light with a sharp shadow under it. */
  fold: [
    ramp([-1, "bccfe0"], [-0.72, "d6d2cf"], [-0.45, "ebcbb0"], [-0.22, "eda25c"], [-0.06, "ea701f"], [0.05, "a83e0c"], [0.17, "1a0a05"], [0.3, "0b0b0d"], [0.52, "6b7a88"], [0.8, "aebfce"], [1.15, "c2d0de"]),
    ramp([-1, "a9bcc2"], [-0.7, "bfb9b7"], [-0.42, "dba494"], [-0.2, "f27a58"], [-0.04, "fc4a26"], [0.08, "9c2a0e"], [0.2, "160603"], [0.34, "08080a"], [0.58, "5f6c74"], [0.85, "9fb0b6"], [1.15, "b6c4c9"]),
    ramp([-1, "e9e0d3"], [-0.7, "e6d2ba"], [-0.4, "efb97e"], [-0.18, "ee8a36"], [-0.03, "d9530f"], [0.07, "7a2707"], [0.19, "120704"], [0.36, "15171b"], [0.6, "7f8d9b"], [0.88, "b7c5d3"], [1.15, "c8d5e2"]),
  ],
  /** An ember between grey haze and the dark. */
  ember: [
    ramp([-1.1, "8fadb2"], [-0.7, "9da3a3"], [-0.38, "aa978f"], [-0.18, "d06d52"], [0, "fd4717"], [0.14, "d93d14"], [0.34, "6d210b"], [0.55, "150502"], [0.75, "000000"], [1.3, "000000"]),
    ramp([-1.1, "b4c4d0"], [-0.7, "c3bfbd"], [-0.4, "d9b596"], [-0.18, "eb9145"], [0, "f56c1a"], [0.15, "c04a0e"], [0.35, "5b2008"], [0.56, "120603"], [0.8, "030303"], [1.3, "101317"]),
  ],
  /** A mass of warm colour in light haze, without black. */
  bloom: [
    ramp([-1.1, "a5b4b8"], [-0.7, "b6b1ad"], [-0.42, "cf9d8e"], [-0.2, "f27c62"], [-0.02, "fd5230"], [0.4, "fd4626"], [0.9, "f4431f"], [1.3, "ea3c18"]),
    ramp([-1.1, "bccdd8"], [-0.7, "d3cdc6"], [-0.42, "ecc39e"], [-0.18, "f2994d"], [0.02, "f0741f"], [0.45, "e8590f"], [0.9, "c9430a"], [1.3, "a83507"]),
  ],
} as const;
/**
 * The colour of the light, so bands can be told apart. `turn` moves the orange of the palettes round the colour circle, in
 * degrees; the haze turns with it. How light and dark a picture is stays the same, so text on it stays as easy to read.
 */
const tones = [
  { name: "orange", turn: 0, lift: 0 }, { name: "red", turn: -24, lift: 0 }, { name: "pink", turn: -52, lift: 0.02 },
  { name: "plum", turn: -88, lift: 0 }, { name: "violet", turn: -118, lift: 0 }, { name: "blue", turn: -150, lift: 0 },
  { name: "teal", turn: 152, lift: 0.03 }, { name: "green", turn: 106, lift: 0.03 }, { name: "lime", turn: 74, lift: 0.06 },
  { name: "gold", turn: 42, lift: 0.08 },
] as const;
export type Tone = (typeof tones)[number]["name"];

const toLight = (value: number) => (value /= 255) <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const toScreen = (value: number) => 255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
/** Turns one colour in OKLab, where equal steps look equal. A colour a screen cannot show is made less strong until it can. */
function tint([red, green, blue]: Colour, turn: number, lift: number): Colour {
  if (!turn) return [red, green, blue];
  const [r, g, b] = [toLight(red), toLight(green), toLight(blue)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const along = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, over = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const strength = Math.hypot(along, over), angle = Math.atan2(over, along) + turn * Math.PI / 180;
  // Only the colours of the light get lighter, not the haze or the shadow.
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s + lift * Math.min(1, strength / 0.15);
  for (let keep = 1; ; keep -= 0.04) {
    const a = Math.cos(angle) * strength * keep, c = Math.sin(angle) * strength * keep;
    const x = (lightness + 0.3963377774 * a + 0.2158037573 * c) ** 3, y = (lightness - 0.1055613458 * a - 0.0638541728 * c) ** 3, z = (lightness - 0.0894841775 * a - 1.291485548 * c) ** 3;
    const mixed = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
    if (keep <= 0.04 || mixed.every((part) => part > -0.002 && part < 1.002))
      return mixed.map((part) => toScreen(Math.min(1, Math.max(0, part)))) as unknown as Colour;
  }
}
/** The seed also picks the colour, apart from the dice, so the shape of a band's picture stays what it was. */
const toneOf = (seed: string) => tones[(Math.imul(parseInt(seed, 16) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) % tones.length].name;

type Kind = keyof typeof palettes;
// The fold is the richest of the three, so it comes up most often.
const kinds: Kind[] = ["fold", "ember", "fold", "bloom", "fold", "ember"];

/** A short number for a band, or for a booking that has no band yet. Band pages and emails get this one, so they never carry the booking's own id. */
export function bandSeed(id: string) {
  let state = 0x811c9dc5;
  for (let index = 0; index < id.length; index++) state = Math.imul(state ^ id.charCodeAt(index), 0x01000193);
  return (state >>> 0).toString(16).padStart(8, "0");
}

export type PhotoFocus = { x: number; y: number };
type Pictured = { id: string; act?: string; photo?: string; photoFocus?: PhotoFocus };
/** The seed follows the band's name, so a band has the same colours at every show. */
export const gradientSeed = ({ id, act }: Pictured) => bandSeed(act?.trim().toLowerCase().replace(/\s+/g, " ") || id);
/** What to show for a booking: the picture that was uploaded, with the point to keep in view, or the seed of its gradient. */
export const bandPicture = (booking: Pictured) =>
  booking.photo ? booking.photo + (booking.photoFocus ? `-${booking.photoFocus.x}-${booking.photoFocus.y}` : "") : gradientSeed(booking);

/** Takes apart what bandPicture() gives. `photo` is empty for a gradient, and `focus` when nobody chose one. */
export function readBandPicture(picture: string): { photo?: string; focus?: PhotoFocus } {
  const [name, x, y] = picture.split("-");
  return name.length === 32 ? { photo: name, focus: y === undefined ? undefined : { x: Number(x), y: Number(y) } } : {};
}

/**
 * Where a picture lies in its frame, in percent as `background-position` counts it. A little further out than the point
 * itself, which brings a face near an edge towards the middle of a wide frame instead of cutting its top.
 */
export function photoPosition({ x, y }: PhotoFocus): PhotoFocus {
  const out = (part: number) => Math.min(100, Math.max(0, Math.round(50 + (part - 50) * 1.4)));
  return { x: out(x), y: out(y) };
}

/** Numbers from 0 to 1 that depend only on the seed (mulberry32). */
function dice(seed: string) {
  let state = parseInt(seed, 16) | 0;
  return () => {
    state = state + 0x6d2b79f5 | 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}

const low = -1.8, high = 1.8, steps = 512;
/** The colours as one smooth strip. Blurring it takes away the visible stripes between two stops. */
function strip(stops: readonly Stop[], blur: number) {
  const sharp = Array.from({ length: steps }, (_, index): Colour => {
    const at = low + (high - low) * index / (steps - 1);
    const next = stops.findIndex(([edge]) => edge > at);
    if (next === 0) return stops[0][1];
    if (next === -1) return stops[stops.length - 1][1];
    const [from, a] = stops[next - 1], [to, b] = stops[next], mix = (at - from) / (to - from);
    return [a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix, a[2] + (b[2] - a[2]) * mix];
  });
  const reach = Math.round(blur / (high - low) * steps);
  return sharp.map((_, index): Colour => {
    const sum = [0, 0, 0];
    let total = 0;
    for (let offset = -reach * 2; offset <= reach * 2; offset++) {
      const weight = Math.exp(-0.5 * (offset / reach) ** 2);
      const colour = sharp[Math.min(steps - 1, Math.max(0, index + offset))];
      for (let part = 0; part < 3; part++) sum[part] += colour[part] * weight;
      total += weight;
    }
    return [sum[0] / total, sum[1] / total, sum[2] / total];
  });
}
/** The same colours with the dark ones left out, for the places where the shadow fades away. */
const withoutShadow = (stops: readonly Stop[]) => stops.filter(([, [red, green, blue]]) => red + green + blue > 250);

/** The pixels, row by row from the top, as red, green and blue. */
export function bandGradientPixels(seed: string, { width, height } = drawn, tone: Tone = toneOf(seed)) {
  const roll = dice(seed);
  const between = (low: number, high: number) => low + (high - low) * roll();
  const kind = kinds[Math.floor(roll() * kinds.length)];
  const { turn, lift } = tones.find(({ name }) => name === tone)!;
  const stops = palettes[kind][Math.floor(roll() * palettes[kind].length)].map(([at, colour]): Stop => [at, tint(colour, turn, lift)]);
  const flip = roll() < 0.5 ? -1 : 1;
  const angle = flip * between(0.12, kind === "fold" ? 0.75 : 1.15);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const shift = between(-0.22, 0.22) + (kind === "bloom" ? 0.15 : 0), bend = between(0.25, 0.8) * (roll() < 0.5 ? -1 : 1), centre = between(-0.6, 0.6);
  const wave = between(0.06, 0.2), pace = between(1.4, 2.6), phase = between(0, 6.28);
  const spread = between(0.75, 1.25), widen = between(-0.45, 0.45);
  const full = strip(stops, 0.07), open = strip(withoutShadow(stops), 0.12);
  const shade = roll() < 0.5 ? -1 : 1, fade = between(-0.5, 0.2);
  const pixels = new Uint8Array(width * height * 3);
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const x = (column / (width - 1) * 2 - 1) * 1.25, y = row / (height - 1) * 2 - 1;
    const along = x * cos + y * sin, across = y * cos - x * sin;
    // The edge is a bent line. The colours lie close together at one end of it and far apart at the other.
    const edge = shift + bend * (along - centre) ** 2 * 0.5 + wave * Math.sin(along * pace + phase);
    const distance = (across - edge) * spread * (1 + widen * along) + 0.07 * Math.sin(across * 2.3 + along * 1.7 + phase);
    const at = Math.min(steps - 1, Math.max(0, (distance - low) / (high - low) * (steps - 1)));
    const before = Math.floor(at), after = Math.min(steps - 1, before + 1), part = at - before;
    const dark = Math.min(1, Math.max(0, (along * shade - fade) / (kind === "ember" ? 1.7 : 0.9) + 0.6)), shadow = dark * dark * (3 - 2 * dark);
    for (let channel = 0; channel < 3; channel++) {
      const strong = full[before][channel] * (1 - part) + full[after][channel] * part;
      const soft = open[before][channel] * (1 - part) + open[after][channel] * part;
      pixels[(row * width + column) * 3 + channel] = Math.round(soft + (strong - soft) * shadow);
    }
  }
  return { width, height, pixels };
}

const made = new Map<string, string>();
/** The picture as an address for an image, made in the browser without asking the server. */
export function bandGradient(seed: string, tone?: Tone) {
  const key = seed + (tone ?? ""), known = made.get(key);
  if (known) return known;
  const { width, height, pixels } = bandGradientPixels(seed, drawn, tone);
  // An uncompressed bitmap: a fixed header, then rows from the bottom up, as blue, green and red.
  const size = 54 + pixels.length;
  const file = new Uint8Array(size), head = new DataView(file.buffer);
  file.set([0x42, 0x4d]);
  head.setUint32(2, size, true); head.setUint32(10, 54, true); head.setUint32(14, 40, true);
  head.setInt32(18, width, true); head.setInt32(22, height, true); head.setUint16(26, 1, true); head.setUint16(28, 24, true);
  for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) {
    const from = (row * width + column) * 3, to = 54 + ((height - 1 - row) * width + column) * 3;
    file[to] = pixels[from + 2]; file[to + 1] = pixels[from + 1]; file[to + 2] = pixels[from];
  }
  let text = "";
  for (let index = 0; index < size; index += 8192) text += String.fromCharCode(...file.subarray(index, index + 8192));
  const address = "data:image/bmp;base64," + btoa(text);
  if (made.size > 60) made.clear();
  made.set(key, address);
  return address;
}
