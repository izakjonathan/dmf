import { z } from "zod";

// One bento palette for workspace and private links; published overrides stay intact.
// Every override uses the same token across every Stagebook route.
export const themeGroups = [
  { title: "Surfaces and text", colors: [
    ["canvas", "Page background", "#000000"],
    ["panel", "Panels, dock and fields", "#161619"],
    ["raised", "Raised and hover surfaces", "#202025"],
    ["text", "Main text", "#f6efe6"],
    ["muted", "Secondary text", "#bab5bf"],
    ["line", "Dividers", "#424147"],
    ["field", "Field and control outlines", "#787582"],
  ]},
  { title: "Actions and status", colors: [
    ["accent", "Primary action and focus", "#d7f795"],
    ["action-text", "Text on primary actions", "#151a0e"],
    ["action-hover", "Primary action hover", "#e7ffbd"],
    ["selected", "Selected tabs and hints", "#262e1f"],
    ["danger", "Error and destructive text", "#ffb3bc"],
    ["error-panel", "Error background", "#301b22"],
    ["error-line", "Error outline", "#926272"],
    ["success", "Success text", "#bde6b5"],
    ["success-panel", "Success background", "#19291d"],
    ["success-line", "Success outline", "#557c58"],
    ["warning", "Warning text and marker", "#ffd593"],
  ]},
  { title: "Artwork and chrome", colors: [
    ["detail", "Performance header background", "#e8caff"],
    ["detail-text", "Performance header text", "#291732"],
    ["poster", "Sign-in and registration header", "#1c1824"],
    ["poster-text", "Registration header text", "#f3dbff"],
    ["poster-art", "Sign-in artwork and label", "#dfbbff"],
    ["chrome", "Browser bar", null],
    ["overlay", "Modal dimming color", "#000000"],
    ["shadow", "Shadow color", "#000000"],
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

export function colorFor(palette: Palette, key: ThemeColor, _scope: "public" | "venue"): string {
  const definition = themeColors.find(([id]) => id === key)!;
  return palette[key] ?? definition[2] ?? colorFor(palette, "canvas", _scope);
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
    (palette[ink] || palette[surface]) && (["venue", "public"] as const).some((scope) =>
      contrast(colorFor(palette, ink, scope), colorFor(palette, surface, scope)) < 2,
    ),
  ).map(([, , label]) => label);
}

export function changedContrastWarnings(palette: Palette) {
  const warnings = new Set<string>();
  for (const [ink, background, label] of pairs) {
    if (!palette[ink] && !palette[background]) continue;
    for (const scope of ["venue", "public"] as const) {
      if (contrast(colorFor(palette, ink, scope), colorFor(palette, background, scope)) < 4.5)
        warnings.add(label);
    }
  }
  return [...warnings];
}
