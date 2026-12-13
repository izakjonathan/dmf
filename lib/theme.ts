import { z } from "zod";

// One show-workspace palette for workspace and private links; published overrides stay intact.
// Every override uses the same token across every Stagebook route.
export const themeGroups = [
  { title: "Surfaces and text", colors: [
    ["canvas", "Page background", "#000000"],
    ["panel", "Panels, dock and fields", "#18171c"],
    ["raised", "Raised and hover surfaces", "#24232b"],
    ["canvas-text", "Text on page background", "#f7f7f7"],
    ["canvas-muted", "Secondary text on page background", "#bcbcbc"],
    ["text", "Text inside cards", "#f7f7f7"],
    ["muted", "Secondary text inside cards", "#bcbcbc"],
    ["line", "Dividers", "#37353f"],
    ["field", "Field and control outlines", "#827f8b"],
  ]},
  { title: "Actions and status", colors: [
    ["accent", "Primary actions", "#d6fd3e"],
    ["action-text", "Text on primary actions", "#0c0b10"],
    ["action-hover", "Primary action hover", "#e2ff75"],
    ["selected", "Selected tabs and hints", "#303725"],
    ["danger", "Error and destructive text", "#ffb1ba"],
    ["error-panel", "Error background", "#3d2029"],
    ["error-line", "Error outline", "#ab6576"],
    ["success", "Success text", "#cbe4ab"],
    ["success-panel", "Success background", "#29351f"],
    ["success-line", "Success outline", "#5b7448"],
    ["warning", "Warning text and marker", "#efb775"],
  ]},
  { title: "Artwork and chrome", colors: [
    ["detail", "Performance header background", "#d6fd3e"],
    ["detail-text", "Performance header text", "#0c0b10"],
    ["poster", "Show cards and guest headers", "#d6fd3e"],
    ["poster-text", "Text on show cards and guest headers", "#0c0b10"],
    ["poster-art", "Sign-in artwork and label", "#0c0b10"],
    ["chrome", "Browser bar", null],
    ["overlay", "Backdrop tint when blur is off", "#000000"],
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
  ["canvas-text", "canvas", "Main text on page"],
  ["canvas-muted", "canvas", "Secondary text on page"],
  ["text", "panel", "Text inside panels and fields"],
  ["muted", "panel", "Secondary text inside panels"],
  ["accent", "panel", "Accent text inside cards"],
  ["accent", "selected", "Active navigation"],
  ["action-text", "accent", "Primary button label"],
  ["action-text", "action-hover", "Primary button hover label"],
  ["detail-text", "detail", "Performance header"],
  ["poster-text", "poster", "Registration header"],
  ["poster-art", "poster", "Sign-in label"],
  ["danger", "error-panel", "Error messages"],
  ["success", "success-panel", "Success messages"],
  ["warning", "panel", "Warnings inside cards"],
] as const;

// Text pairs must meet WCAG AA (4.5:1) before a theme can be published.
export function criticalContrastWarnings(palette: Palette) {
  const critical = [pairs[0], pairs[2], pairs[3], pairs[5], pairs[6]];
  return critical.filter(([ink, surface]) =>
    (palette[ink] || palette[surface]) && (["venue", "public"] as const).some((scope) =>
      contrast(colorFor(palette, ink, scope), colorFor(palette, surface, scope)) < 4.5,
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
