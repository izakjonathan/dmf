import { z } from "zod";

// Defaults are shared across workspace and guest routes. Published overrides apply in both modes.
export const themeGroups = [
  { title: "Surfaces and text", colors: [
    ["canvas", "Page background", "#f4f4f4", "#111111"],
    ["panel", "Panels, dock and fields", "#f4f4f4", "#111111"],
    ["raised", "Raised and hover surfaces", "#e6e6e6", "#252525"],
    ["text", "Main text", "#111111", "#f4f4f4"],
    ["muted", "Secondary text", "#565656", "#b5b5b5"],
    ["line", "Dividers", "#b8b8b8", "#515151"],
    ["field", "Field and control outlines", "#777777", "#898989"],
  ]},
  { title: "Actions and status", colors: [
    ["accent", "Primary action and focus", "#111111", "#f4f4f4"],
    ["action-text", "Text on primary actions", "#f4f4f4", "#111111"],
    ["action-hover", "Primary action hover", "#363636", "#d2d2d2"],
    ["selected", "Selected tabs and hints", "#dedede", "#333333"],
    ["danger", "Error and destructive text", "#111111", "#f4f4f4"],
    ["error-panel", "Error background", "#e6e6e6", "#252525"],
    ["error-line", "Error outline", "#565656", "#b5b5b5"],
    ["success", "Success text", "#111111", "#f4f4f4"],
    ["success-panel", "Success background", "#e6e6e6", "#252525"],
    ["success-line", "Success outline", "#777777", "#898989"],
    ["warning", "Warning text and marker", "#111111", "#f4f4f4"],
  ]},
  { title: "Artwork and chrome", colors: [
    ["detail", "Performance header background", "#f4f4f4", "#111111"],
    ["detail-text", "Performance header text", "#111111", "#f4f4f4"],
    ["poster", "Sign-in and registration header", "#111111", "#f4f4f4"],
    ["poster-text", "Registration header text", "#f4f4f4", "#111111"],
    ["poster-art", "Sign-in artwork and label", "#f4f4f4", "#111111"],
    ["chrome", "Browser bar", null, null],
    ["overlay", "Modal dimming color", "#111111", "#111111"],
    ["shadow", "Shadow color", "#111111", "#111111"],
  ]},
] as const;

export type ThemeColor = (typeof themeGroups)[number]["colors"][number][0];
export type Palette = Partial<Record<ThemeColor, string>>;
export type ThemeSnapshot = { palette: Palette; revision: string | null };
export const themeColors = themeGroups.flatMap(({ colors }) => [...colors]);
export const cssColor = (key: ThemeColor) => `--sb-${key}`;
const hex = z.string().regex(/^#[0-9a-f]{6}$/i).transform((value) => value.toLowerCase());
export const paletteSchema = z.object(
  Object.fromEntries(themeColors.map(([key]) => [key, hex.optional()])) as Record<ThemeColor, z.ZodOptional<typeof hex>>,
).strict();
export const publishSchema = z.object({
  palette: paletteSchema,
  revision: z.string().min(1).max(128).nullable(),
}).strict();

export function paletteCss(palette: Palette) {
  const clean = paletteSchema.parse(palette);
  return `:root{${themeColors.map(([key]) =>
    clean[key] ? `${cssColor(key)}:${clean[key]};` : "",
  ).join("")}}\n`;
}

export type ColorMode = "light" | "dark";

export function colorFor(palette: Palette, key: ThemeColor, mode: ColorMode): string {
  const definition = themeColors.find(([id]) => id === key)!;
  return palette[key] ?? definition[mode === "dark" ? 3 : 2]
    ?? colorFor(palette, "canvas", mode);
}

export function defaultPaletteCss() {
  const values = (mode: ColorMode) => themeColors.map(([key, , light, dark]) => {
    const value = mode === "dark" ? dark : light;
    return value ? `--sw-${key}:${value};` : "";
  }).join("");
  return `:root{${values("light")}}@media(prefers-color-scheme:dark){:root:not([data-color-mode="light"]){${values("dark")}}}:root[data-color-mode="dark"]{${values("dark")}}`;
}

function luminance(value: string) {
  const channels = [1, 3, 5].map((at) => {
    const n = parseInt(value.slice(at, at + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
export function contrast(a: string, b: string) {
  const ab = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (ab[0] + 0.05) / (ab[1] + 0.05);
}
const pairs = [
  ["text", "canvas", "Main text on page"],
  ["muted", "canvas", "Secondary text on page"],
  ["text", "panel", "Text inside panels and fields"],
  ["muted", "panel", "Secondary text inside panels"],
  ["accent", "canvas", "Accent text on page"],
  ["accent", "selected", "Active navigation"],
  ["action-text", "accent", "Primary button label"],
  ["action-text", "action-hover", "Primary button hover label"],
  ["detail-text", "detail", "Performance header"],
  ["poster-text", "poster", "Registration header"],
  ["poster-art", "poster", "Sign-in label"],
  ["danger", "error-panel", "Error messages"],
  ["success", "success-panel", "Success messages"],
  ["warning", "canvas", "Warnings"],
] as const;

export function criticalContrastWarnings(palette: Palette) {
  const critical = [pairs[0], pairs[3], pairs[5], pairs[6]];
  return critical.filter(([ink, surface]) =>
    (palette[ink] || palette[surface]) && (["light", "dark"] as const).some((mode) =>
      contrast(colorFor(palette, ink, mode), colorFor(palette, surface, mode)) < 2,
    ),
  ).map(([, , label]) => label);
}

export function changedContrastWarnings(palette: Palette) {
  const warnings = new Set<string>();
  for (const [ink, background, label] of pairs) {
    if (!palette[ink] && !palette[background]) continue;
    for (const mode of ["light", "dark"] as const) {
      if (contrast(colorFor(palette, ink, mode), colorFor(palette, background, mode)) < 4.5)
        warnings.add(label);
    }
  }
  return [...warnings];
}
