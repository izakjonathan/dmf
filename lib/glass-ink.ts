/**
 * How the glass on a band's picture keeps its text readable. The glass stays as clear as it was designed; only where the
 * picture behind the words is too dark or too bright does it get a stronger tint, or light text instead of dark.
 */
export type Rgb = readonly [number, number, number];
/** The tint in percent, for the light and the dark look. `lightText`: the light look needs light text here, on clear or on dark glass. */
export type GlassInk = { light: number; dark: number; lightText?: "clear" | "dark" };

export const clearest = { light: 20, dark: 56 } as const;
// The text and surface colours of the control center (app/control.css): --calm-text, --calm-surface and --desk-on-ink.
const ink: Rgb = [16, 19, 27], paper: Rgb = [255, 255, 255], nightInk: Rgb = [242, 244, 250], night: Rgb = [23, 27, 39];
// A little over 4.5, for the grain and the bend that are not part of the sum.
const enough = 4.9;
// The sheen and glow lie on top of the tint and make the glass lighter. That only matters under light text.
const sheen = { light: 0.15, dark: 0.1 } as const;

/** How much light one part of a screen colour gives, from 0 to 1. */
export const toLight = (value: number) => (value /= 255) <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
export const luminance = ([r, g, b]: Rgb) => 0.2126 * toLight(r) + 0.7152 * toLight(g) + 0.0722 * toLight(b);
export const contrast = (a: Rgb, b: Rgb) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
export const blend = (under: Rgb, over: Rgb, share: number) => under.map((value, i) => value + (over[i] - value) * share) as unknown as Rgb;
/** The glass shows the picture at 150% saturation. */
const vivid = (colour: Rgb) => {
  const grey = 0.213 * colour[0] + 0.715 * colour[1] + 0.072 * colour[2];
  return colour.map((value) => Math.min(255, Math.max(0, grey + (value - grey) * 1.5))) as unknown as Rgb;
};

function needed(under: Rgb, over: Rgb, text: Rgb, from: number, lift = 0) {
  let share = from;
  while (share < 100 && contrast(blend(blend(under, over, share / 100), paper, lift), text) < enough) share += 2;
  return Math.min(share, 100);
}

/** `colours` are the parts of the picture behind the words. */
export function glassInk(colours: Iterable<Rgb>): GlassInk {
  let darkest: Rgb | undefined, brightest: Rgb | undefined;
  for (const colour of colours) {
    const seen = vivid(colour);
    if (!darkest || luminance(seen) < luminance(darkest)) darkest = seen;
    if (!brightest || luminance(seen) > luminance(brightest)) brightest = seen;
  }
  if (!darkest || !brightest) return clearest;
  const dark = needed(brightest, night, nightInk, clearest.dark, sheen.dark);
  const light = needed(darkest, paper, ink, clearest.light);
  if (light === clearest.light) return { light, dark };
  if (needed(brightest, paper, nightInk, clearest.light, sheen.light) === clearest.light) return { light: clearest.light, dark, lightText: "clear" };
  // Bright and dark behind the same words: whichever glass can stay the clearest.
  const shaded = needed(brightest, ink, nightInk, clearest.light, sheen.light);
  return shaded < light ? { light: shaded, dark, lightText: "dark" } : { light, dark };
}
