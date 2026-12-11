export const workbookReports = {
  "skat-monthly": { label: "SKAT monthly review", byYear: true },
  "skat-annual": { label: "SKAT annual overview", byYear: true },
  "kk-first-half": { label: "Copenhagen half-year settlement", byYear: true },
  "kk-annual": { label: "Copenhagen annual settlement", byYear: true },
  "honorarium-clips": { label: "Honorarium clips", byYear: false },
  accountant: { label: "Accountant ledger", byYear: false },
} as const;

export type WorkbookReport = keyof typeof workbookReports;

export function isWorkbookReport(value: string): value is WorkbookReport {
  return Object.hasOwn(workbookReports, value);
}

export const reportingYear = /^[1-9]\d{3}$/;
