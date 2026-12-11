import { isIsoDate } from "./civil-date.ts";

/** eIndkomst online CSV, confirmed domestic personal honoraria only (type 05 / field 36).
 * Header and sparse row layout: Skattestyrelsen's official Lonskabelon (159106).
 * This deliberately does not implement corrections, foreign payees or CVR recipients.
 */
export const eindkomstFields = [
  "1000-5", "1000-12", "1000-14", "2001-4", "5000-4", "5000-6",
  "5000-7", "5000-8", "5000-10", "5000-12", "6000-4", "B0036",
] as const;

export type FilingMode = "T" | "P";
export type EindkomstPayment = {
  id: string;
  musicianId: string;
  recipientCpr: string;
  periodStart: string;
  periodEnd: string;
  paidOn: string;
  amount: number; // Integer øre, not a tariff or a netted total.
  approved: boolean;
};

const digits = (value: string) => value.trim().replace(/[ -]/g, "");
// Keep the reporting-specific year boundary separate from general date validity.
const filingDate = (value: string) => isIsoDate(value) && Number(value.slice(0, 4)) >= 1900;

function domesticCpr(value: string) {
  const clean = digits(value);
  // A format check, not an identity check or a modulus-11 check.
  if (!/^\d{10}$/.test(clean) || Number(clean.slice(0, 2)) < 1 ||
      Number(clean.slice(0, 2)) > 31 || Number(clean.slice(2, 4)) < 1 || Number(clean.slice(2, 4)) > 12)
    throw Error("Enter a valid-format 10-digit Danish CPR number for every selected recipient.");
  return clean;
}
export function eindkomstSeNumber(value: string) {
  const clean = digits(value);
  if (!/^\d{8}$/.test(clean) || clean === "00000000")
    throw Error("Enter the registered 8-digit reporting numbers from TastSelv.");
  return clean;
}
const fileDate = (date: string) => date.replaceAll("-", "");
const amountDkk = (ore: number) => `${Math.floor(ore / 100)},${String(ore % 100).padStart(2, "0")}`;
async function fingerprint(input: readonly string[], tag: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(input))));
  return tag + Array.from(digest.subarray(0, 7), (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}

export async function makeEindkomstFile({
  payer, reporter, mode, entries, today, attempt,
}: {
  payer: string;
  reporter: string;
  mode: FilingMode;
  entries: readonly EindkomstPayment[];
  today: string;
  attempt?: string;
}) {
  if (mode !== "T" && mode !== "P") throw Error("Choose Test or Production.");
  const reportingEntity = eindkomstSeNumber(reporter || payer);
  const payingEntity = eindkomstSeNumber(payer);
  if (!entries.length || entries.length > 9998)
    throw Error("Select between 1 and 9,998 payment records.");
  const ids = new Set<string>();
  const people = new Map<string, string>();
  const cprs = new Map<string, string>();
  const groups = new Map<string, {
    dates: [string, string, string, string];
    sums: Map<string, number>;
    ids: string[];
  }>();
  for (const entry of entries) {
    if (!entry.approved) throw Error("Review all selected entries as unreported Danish B-income first.");
    if (!entry.id || !entry.musicianId || ids.has(entry.id)) throw Error("Payment records must be distinct.");
    ids.add(entry.id);
    const cpr = domesticCpr(entry.recipientCpr);
    if ((people.has(entry.musicianId) && people.get(entry.musicianId) !== cpr) ||
        (cprs.has(cpr) && cprs.get(cpr) !== entry.musicianId))
      throw Error("Two musician records share a CPR number, or one musician has different CPR numbers. Reconcile them before exporting.");
    people.set(entry.musicianId, cpr);
    cprs.set(cpr, entry.musicianId);
    if (![entry.periodStart, entry.periodEnd, entry.paidOn, today].every(filingDate) ||
        entry.periodEnd < entry.periodStart || entry.paidOn > today)
      throw Error("Verify the work start and end dates and ensure the recorded payment date is not in the future.");
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0 || entry.amount > 999999999999)
      throw Error("Only positive, recorded DKK honoraria can be included.");
    const dates: [string, string, string, string] = [
      fileDate(entry.periodStart), fileDate(entry.periodEnd), fileDate(entry.paidOn),
      entry.paidOn < entry.periodEnd ? "F" : "B",
    ];
    const key = dates.join("-");
    const group = groups.get(key) ?? { dates, sums: new Map<string, number>(), ids: [] };
    const sum = (group.sums.get(cpr) || 0) + entry.amount;
    if (sum > 999999999999) throw Error("The eIndkomst amount limit was exceeded.");
    group.sums.set(cpr, sum);
    group.ids.push(entry.id);
    groups.set(key, group);
  }

  const sorted = [...groups.entries()].sort(([, a], [, b]) =>
    a.dates[2].localeCompare(b.dates[2]) || a.dates[0].localeCompare(b.dates[0]) || a.dates[1].localeCompare(b.dates[1]));
  const attemptKey = attempt ? [attempt] : [];
  const batch = await fingerprint([reportingEntity, payingEntity, mode, ...attemptKey,
    ...sorted.flatMap(([key, group]) => [key, ...group.ids.sort()])], "SB");
  const lines = [eindkomstFields.join(";")];
  for (const [key, group] of sorted) {
    // Keep re-downloads stable while giving independent payments for these dates their own ID.
    const groupId = await fingerprint([payingEntity, mode, ...attemptKey, key, ...group.ids], "SG");
    let firstInGroup = true;
    for (const [cpr, amount] of [...group.sums.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const firstInFile = lines.length === 1;
      lines.push([
        ...(firstInFile ? [reportingEntity, batch, mode, payingEntity] : ["", "", "", ""]),
        ...(firstInGroup ? [groupId, ...group.dates, "05"] : ["", "", "", "", "", ""]),
        cpr, amountDkk(amount),
      ].join(";"));
      firstInGroup = false;
    }
  }
  // The format is digits and ASCII codes only, so these bytes are also ISO-8859-1.
  return { csv: lines.join("\r\n") + "\r\n", batch, rowCount: lines.length - 1 };
}
