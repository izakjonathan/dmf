export const amountHint = "Write the amount like 3.150 or 3.150,50.";

/**
 * Reads an amount in kroner as people type it in Denmark and returns øre: 3150, 3.150, 3150,50 or 3.150,50.
 * A point followed by one or two last digits is read as a decimal point. Anything unclear gives null.
 */
export function parseKroner(input: string) {
  const text = input.replace(/\s/g, "").replace(/kr\.?$/i, "");
  const danish = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text);
  const point = /^(\d+)\.(\d{1,2})$/.exec(text);
  const [, whole, part = ""] = danish ?? point ?? [];
  if (!whole) return null;
  const minor = Number(whole.replaceAll(".", "")) * 100 + Number(part.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}
