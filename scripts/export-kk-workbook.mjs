import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { kkWorkbookCsv } from "../lib/kk-workbook-reports.ts";

const minorUnits = z.number().safe().int().nullable();
const source = z.object({
  concerts: z.array(z.object({
    contractId: z.string(),
    performedOn: z.string(),
    act: z.string(),
    venue: z.string(),
    ticketPriceMinor: minorUnits,
    entranceIncomeMinor: minorUnits,
    musicianCount: z.number().safe().int().nonnegative().nullable(),
    tookPlace: z.boolean(),
    approvedClips: z.number().finite().nonnegative(),
  })),
  honoraria: z.array(z.object({ contractId: z.string(), paidAmountMinor: minorUnits })),
});

try {
  const [view, year, input, output, ...extra] = process.argv.slice(2);
  if (!["first-half", "annual"].includes(view) || !/^\d{4}$/.test(year ?? "") || !input || !output || extra.length)
    throw new Error("Missing export options.");
  const { concerts, honoraria } = source.parse(JSON.parse(await readFile(input, "utf8")));
  const csv = kkWorkbookCsv(concerts, honoraria, year, view);
  await writeFile(output, csv, { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log("Created the Copenhagen grant CSV.");
} catch {
  console.error("Copenhagen grant export stopped. Check the report type, year, source contracts, and output path.");
  process.exitCode = 1;
}
