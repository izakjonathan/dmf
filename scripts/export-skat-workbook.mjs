import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { skatWorkbookCsv } from "../lib/skat-workbook-reports.ts";

const record = z.object({
  contractId: z.string(),
  musicianName: z.string(),
  recipientId: z.string(),
  recipientIdType: z.string(),
  paymentCategory: z.string(),
  paidOn: z.string(),
  paidAmountMinor: z.number().safe().int(),
  incomePeriodFrom: z.string(),
  incomePeriodTo: z.string(),
  reportingSeNumber: z.string(),
  reportingStatus: z.string(),
  reviewStatus: z.string(),
});

try {
  const [view, year, input, output, ...extra] = process.argv.slice(2);
  if (!["monthly", "annual"].includes(view) || !/^\d{4}$/.test(year ?? "") || !input || !output || extra.length)
    throw new Error("Missing export options.");
  const honoraria = record.array().parse(JSON.parse(await readFile(input, "utf8")));
  const csv = skatWorkbookCsv(honoraria, year, view);
  await writeFile(output, csv, { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log("Created the protected SKAT workbook CSV.");
} catch {
  console.error("SKAT CSV export stopped. Check the report type, year, input format, and that the output file does not exist.");
  process.exitCode = 1;
}
