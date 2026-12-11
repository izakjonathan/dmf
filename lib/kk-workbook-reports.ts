import { isIsoDate } from "./civil-date.ts";
import { amountDkk, workbookReportCsv } from "./workbook-report-csv.ts";

export type GrantConcert = {
  contractId: string;
  performedOn: string;
  act: string;
  venue: string;
  ticketPriceMinor: number | null;
  entranceIncomeMinor: number | null;
  musicianCount: number | null;
  tookPlace: boolean;
  approvedClips: number;
};

export type GrantHonorarium = { contractId: string; paidAmountMinor: number | null };

const headers = [
  "Dag og måned", "Kunstnere/ensembler og evt. koncertsted", "Billetpris",
  "Entréindtægt", "Honorarudgifter", "Antal musikere", "Anvendte klip", "Honorar pr. musiker",
];

export function kkWorkbookCsv(
  concerts: readonly GrantConcert[],
  honoraria: readonly GrantHonorarium[],
  year: string,
  view: "first-half" | "annual",
) {
  if (!/^\d{4}$/.test(year)) throw new Error("Choose a four-digit reporting year.");
  const included = concerts.filter((concert) =>
    concert.tookPlace && concert.approvedClips > 0 && isIsoDate(concert.performedOn) &&
    concert.performedOn.startsWith(year + "-") &&
    (view === "annual" || concert.performedOn.slice(5, 7) < "07"),
  );
  const totals = new Map<string, number>();
  for (const concert of included) {
    if (!concert.contractId || totals.has(concert.contractId))
      throw new Error("Check missing or duplicate source contract IDs.");
    totals.set(concert.contractId, 0);
  }
  for (const { contractId, paidAmountMinor } of honoraria) {
    const total = totals.get(contractId);
    if (total === undefined || paidAmountMinor === null) continue;
    if (!Number.isSafeInteger(paidAmountMinor) || !Number.isSafeInteger(total + paidAmountMinor))
      throw new Error("Honorarium amount is outside the supported range.");
    totals.set(contractId, total + paidAmountMinor);
  }

  return workbookReportCsv([headers, ...included.map((concert) => {
    const paid = totals.get(concert.contractId)!;
    const [, month, day] = concert.performedOn.split("-");
    const perMusician = concert.musicianCount
      ? Math.sign(paid) * Math.round(Math.abs(paid) / concert.musicianCount)
      : null;
    return [
      day + "." + month,
      concert.act + " – " + concert.venue,
      concert.ticketPriceMinor === null ? "" : amountDkk(concert.ticketPriceMinor),
      concert.entranceIncomeMinor === null ? "" : amountDkk(concert.entranceIncomeMinor),
      amountDkk(paid),
      concert.musicianCount === null ? "" : String(concert.musicianCount),
      String(concert.approvedClips).replace(".", ","),
      perMusician === null ? "" : amountDkk(perMusician),
    ];
  })]);
}
