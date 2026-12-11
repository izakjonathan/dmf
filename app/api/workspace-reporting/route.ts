import { admin, demoEnabled, fail, json, RequestError } from "@/lib/server";
import { postgresWorkspaceEnabled } from "@/lib/workspace-postgres";
import { archivedReportCsv, readReportingArchive, recordReportExport, reportingArchiveSummary } from "@/lib/workspace-reporting";
import { isWorkbookReport, reportingYear, workbookReports } from "@/lib/workbook-report-options";

export async function GET(req: Request) {
  try {
    if (!postgresWorkspaceEnabled() || demoEnabled())
      throw new RequestError("The workbook archive is unavailable.", 404);
    await admin();
    const site = req.headers.get("Sec-Fetch-Site");
    if (site === "cross-site" || site === "same-site")
      throw new RequestError("Open reports from Stagebook Control.", 403);

    const params = new URL(req.url).searchParams;
    const report = params.get("report");
    const year = params.get("year");
    const invalidReport = () => new RequestError("Choose a valid workbook report and reporting year.");
    if (report !== null && !isWorkbookReport(report)) throw invalidReport();
    if (report === null ? params.size !== 0 : (
      workbookReports[report].byYear
        ? params.size !== 2 || !year || !reportingYear.test(year)
        : params.size !== 1
    )) throw invalidReport();

    const archive = await readReportingArchive();
    if (!archive) {
      if (report !== null) throw new RequestError("The workbook archive is unavailable.", 404);
      return json({ archive: null });
    }
    const summary = reportingArchiveSummary(archive);
    if (report === null) return json({ archive: summary });
    if (year !== null && !summary.years.includes(year))
      throw new RequestError("Choose a year from the workbook archive.");

    const csv = archivedReportCsv(archive, report, year);
    await recordReportExport(report, year);
    const filename = ["stagebook-archive", report, year].filter(Boolean).join("-") + ".csv";
    return new Response(csv, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
