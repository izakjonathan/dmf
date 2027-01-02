/**
 * How the glass on a band's picture keeps its text readable. The glass stays as clear as it was designed; only where the
 * picture behind the words is too dark or too bright does it get a stronger tint, or light text instead of dark.
 */
import type { GlassChoice } from "./glass-choice.ts";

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
const each = (colour: Rgb, change: (value: number) => number) => colour.map((value) => Math.min(255, Math.max(0, change(value)))) as unknown as Rgb;
const vivid = (colour: Rgb, amount: number) => {
  const grey = 0.213 * colour[0] + 0.715 * colour[1] + 0.072 * colour[2];
  return each(colour, (value) => grey + (value - grey) * amount);
};
/** Each glass in More: its clearest tint in percent, the colour of that tint in dark, its blur in pixels and what it does to the colours behind it (app/taste.css). */
type Material = { light: number; dark: number; night: Rgb; blur: number; lift: number; seen: (colour: Rgb) => Rgb; seenLight?: (colour: Rgb) => Rgb };
export const materials: Record<GlassChoice, Material> = {
  standard: { ...clearest, night, blur: 0, lift: sheen.dark, seen: (colour) => vivid(colour, 1.5) },
  smoke: { light: 20, dark: 20, night: [38, 38, 41], blur: 28, lift: 0.03,
    seen: (colour) => vivid(each(each(each(colour, (v) => v * 1.35), (v) => (v - 127.5) * 1.15 + 127.5), (v) => v * 1.35), 1.25), seenLight: (colour) => vivid(colour, 1.25) },
  fade: { light: 26, dark: 26, night: [4, 4, 5], blur: 34, lift: 0, seen: (colour) => vivid(colour, 1.15) },
  natural: { light: 24, dark: 24, night: [24, 28, 18], blur: 20, lift: 0, seen: (colour) => each(vivid(colour, 1.3), (v) => v * 0.95), seenLight: (colour) => vivid(colour, 1.3) },
  liquid: { light: 18, dark: 18, night: [20, 20, 20], blur: 0, lift: 0.2, seen: (colour) => vivid(colour, 1.15) },
};

function needed(under: Rgb, over: Rgb, text: Rgb, from: number, lift = 0) {
  let share = from;
  while (share < 100 && contrast(blend(blend(under, over, share / 100), paper, lift), text) < enough) share += 2;
  return Math.min(share, 100);
}

/** The darkest and the brightest of the colours, as the glass shows them. */
function ends(colours: Rgb[], seen: (colour: Rgb) => Rgb) {
  const shown = colours.map(seen).sort((a, b) => luminance(a) - luminance(b));
  return { darkest: shown[0], brightest: shown[shown.length - 1] };
}

/** `colours` are the parts of the picture behind the words. */
export function glassInk(colours: Iterable<Rgb>, glass: GlassChoice = "standard"): GlassInk {
  const clear = materials[glass], lift = glass === "standard" ? sheen.light : clear.lift, behind = [...colours];
  if (!behind.length) return { light: clear.light, dark: clear.dark };
  const dark = needed(ends(behind, clear.seen).brightest, clear.night, nightInk, clear.dark, clear.lift);
  const { darkest, brightest } = ends(behind, clear.seenLight ?? clear.seen);
  const light = needed(darkest, paper, ink, clear.light);
  if (light === clear.light) return { light, dark };
  if (needed(brightest, paper, nightInk, clear.light, lift) === clear.light) return { light: clear.light, dark, lightText: "clear" };
  // Bright and dark behind the same words: whichever glass can stay the clearest.
  const shaded = needed(brightest, ink, nightInk, clear.light, lift);
  return shaded < light ? { light: shaded, dark, lightText: "dark" } : { light, dark };
}
