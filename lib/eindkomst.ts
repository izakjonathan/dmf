import { isIsoDate } from "./civil-date.ts";

/** eIndkomst online CSV for AM-liable B-income (type 05 / field 36): Danish-resident individuals on
 * their CPR (6000-4) and Danish sole traders without VAT on their CVR (6000-5). Exactly one of the two
 * is filled per row. Header and sparse row layout: Skattestyrelsen's official Lonskabelon (159106).
 * This deliberately does not implement corrections or foreign payees (field 38 with record 8001).
 */
export const eindkomstFields = [
  "1000-5", "1000-12", "1000-14", "2001-4", "5000-4", "5000-6",
  "5000-7", "5000-8", "5000-10", "5000-12", "6000-4", "6000-5", "B0036",
] as const;

export type FilingMode = "T" | "P";
export type EindkomstPayment = {
  id: string;
  musicianId: string;
  /** Danish-resident individual. */
  recipientCpr?: string;
  /** Danish sole trader without VAT; used instead of a CPR. */
  recipientCvr?: string;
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
function domesticCvr(value: string) {
  const clean = digits(value);
  if (!/^\d{8}$/.test(clean) || clean === "00000000")
    throw Error("Enter the 8-digit CVR number for every selected sole trader.");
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
  const recipients = new Map<string, string>();
  const groups = new Map<string, {
    dates: [string, string, string, string];
    sums: Map<string, number>;
    ids: string[];
  }>();
  for (const entry of entries) {
    if (!entry.approved) throw Error("Review all selected entries as unreported Danish B-income first.");
    if (!entry.id || !entry.musicianId || ids.has(entry.id)) throw Error("Payment records must be distinct.");
    ids.add(entry.id);
    if (Boolean(entry.recipientCpr) === Boolean(entry.recipientCvr))
      throw Error("Each payment needs either a Danish CPR number or, for a sole trader, a CVR number.");
    // "P" + CPR or "V" + CVR: the key sorts and groups rows, and the prefix picks the column.
    const recipient = entry.recipientCvr ? "V" + domesticCvr(entry.recipientCvr) : "P" + domesticCpr(entry.recipientCpr ?? "");
    if ((people.has(entry.musicianId) && people.get(entry.musicianId) !== recipient) ||
        (recipients.has(recipient) && recipients.get(recipient) !== entry.musicianId))
      throw Error("Two musician records share a CPR or CVR number, or one musician has different numbers. Reconcile them before exporting.");
    people.set(entry.musicianId, recipient);
    recipients.set(recipient, entry.musicianId);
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
    const sum = (group.sums.get(recipient) || 0) + entry.amount;
    if (sum > 999999999999) throw Error("The eIndkomst amount limit was exceeded.");
    group.sums.set(recipient, sum);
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
    for (const [recipient, amount] of [...group.sums.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const firstInFile = lines.length === 1;
      lines.push([
        ...(firstInFile ? [reportingEntity, batch, mode, payingEntity] : ["", "", "", ""]),
        ...(firstInGroup ? [groupId, ...group.dates, "05"] : ["", "", "", "", "", ""]),
        recipient[0] === "P" ? recipient.slice(1) : "", recipient[0] === "V" ? recipient.slice(1) : "",
        amountDkk(amount),
      ].join(";"));
      firstInGroup = false;
    }
  }
  // The format is digits and ASCII codes only, so these bytes are also ISO-8859-1.
  return { csv: lines.join("\r\n") + "\r\n", batch, rowCount: lines.length - 1 };
}
