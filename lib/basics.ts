import { copenhagenDateTime, isIsoDate } from "./civil-date.ts";
import type { Payment } from "./model.ts";

/*
 * Small sums and texts the screens use. They live apart from model.ts because that file checks input with zod,
 * which only the server needs. A screen that takes a value from model.ts sends all of zod to the phone (tests/browser-size.test.ts).
 */

export function validCprFormat(cpr: string) {
  const clean = cpr.replace(/[ -]/g, "");
  if (!/^\d{10}$/.test(clean)) return false;
  const day = Number(clean.slice(0, 2)), month = Number(clean.slice(2, 4));
  return day >= 1 && day <= 31 && month >= 1 && month <= 12;
}

/** Danish tax rules: a fee paid to a person living in Denmark is reported on their CPR number. */
export function needsCpr(person: { payee?: string; residence?: string }) {
  return person.payee !== "Business" && person.residence !== "Abroad";
}

export function hasCpr(person: { cpr?: string; cprOnFile?: boolean }) {
  return Boolean(person.cprOnFile || person.cpr);
}

export function validIban(iban: string) {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let remainder = 0;
  for (const character of iban.slice(4) + iban.slice(0, 4)) {
    const code = character.charCodeAt(0);
    remainder =
      code >= 65
        ? (remainder * 100 + code - 55) % 97
        : (remainder * 10 + code - 48) % 97;
  }
  return remainder === 1;
}

export const dmfConditionsVersion = "dmf-red-2019-en-1";

export const originalDmfPdf = "/legal/DMF_Standardkontrakt.pdf";

/** The typed signature must be the name on the contract. Capitals and extra spaces do not matter. */
export function signsAs(typed: string, name: string) {
  const plain = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("da");
  return plain(typed) === plain(name);
}

export const signatureNameError = (name: string) => `Sign with the name on the contract: ${name.trim()}.`;

export const today = () => copenhagenDateTime().date;

const writtenDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** A stored day such as 2026-12-23, written out: Wed, 23 December 2026. */
export const longDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && isIsoDate(value) ? writtenDay.format(new Date(value + "T12:00:00Z")) : value;

const kroner = (decimals: number) => new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK", minimumFractionDigits: decimals, maximumFractionDigits: 2 });
const whole = kroner(0), exact = kroner(2); // Made once: making one takes far longer than using it, and a list writes hundreds of amounts.
export const money = (øre: number) => (øre % 100 ? exact : whole).format(øre / 100);

export const net = (p: Payment) =>
  p.voidReason ? 0 : p.kind === "Refund" ? -p.amount : p.amount;

export function isoWeek(date: string) {
  // ISO weeks use date-only UTC arithmetic; the day count must be integral.
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const year = day.getUTCFullYear();
  const week = Math.ceil(
    ((day.valueOf() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7,
  );
  return year + "-W" + String(week).padStart(2, "0");
}

export function tariff(date: string) {
  if (date < "2026-04-01") return 0;
  return date >= "2027-04-01" ? 320000 : 315000;
}

export function tariffWarning(date: string, fee: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(fee) || fee <= 0)
    return "";
  const minimum = tariff(date);
  return fee < minimum
    ? "This fee is below DMF's minimum tariff of " +
        (minimum / 100).toLocaleString("da-DK") +
        " kr. per musician."
    : "";
}

export const bandKey = (band: string) =>
  band.trim().replace(/\s+/g, " ").toLowerCase();
