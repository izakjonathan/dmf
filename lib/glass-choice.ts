/** The glass of Stagebook's cards and of the labels on a band's picture, remembered per device. */
export const glassChoices = ["standard", "smoke", "fade", "natural", "liquid"] as const;
export type GlassChoice = (typeof glassChoices)[number];
export const glassKey = "stagebook-glass";

export const readGlass = (value: unknown): GlassChoice => glassChoices.find((choice) => choice === value) ?? "standard";

// Runs before the page paints (see app/page.tsx), so the cards never change while someone looks. Standard has no mark at all.
export const glassScript = `try{var g=localStorage.getItem("${glassKey}");if(${JSON.stringify(glassChoices.slice(1))}.indexOf(g)>-1)document.documentElement.dataset.glass=g}catch(e){}`;
