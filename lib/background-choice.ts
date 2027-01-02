/** The four pictures behind Stagebook's pages. A venue can give each its own in More; without one the built-in picture in `public/backgrounds` shows. */
export const backgroundSlots = ["light-wide", "light-tall", "dark-wide", "dark-tall"] as const;
export type BackgroundSlot = (typeof backgroundSlots)[number];
/** The names of the venue's own pictures (lib/background-picture.ts). */
export type Backgrounds = Partial<Record<BackgroundSlot, string>>;
const key = "stagebook-backgrounds";

// Sets `--bg-<slot>` on <html>, which app/taste.css shows instead of the built-in picture. Also runs as text before the page paints, so it uses nothing from outside.
// `data-own-background` has the looks that have one, for what stands straight on the picture.
function show(slots: readonly string[], chosen: Record<string, unknown>) {
  const { style, dataset } = document.documentElement, own: string[] = [];
  for (const slot of slots) {
    const name = chosen[slot];
    if (typeof name === "string" && /^[a-f0-9]{32}$/.test(name)) {
      style.setProperty("--bg-" + slot, `url("/api/band-picture/${name}") center / cover`);
      own.push(slot.split("-")[0]);
    } else style.removeProperty("--bg-" + slot);
  }
  if (own.length) dataset.ownBackground = own.join(" ");
  else delete dataset.ownBackground;
}
export const backgroundScript = `try{(${show})(${JSON.stringify(backgroundSlots)},JSON.parse(localStorage.getItem("${key}"))||{})}catch(e){}`;

/** Shows the venue's pictures, and remembers them on this device for the next time the page opens. */
export function showBackgrounds(chosen: Backgrounds) {
  show(backgroundSlots, chosen);
  try { localStorage.setItem(key, JSON.stringify(chosen)); } catch { /* They load with the workspace. */ }
}
