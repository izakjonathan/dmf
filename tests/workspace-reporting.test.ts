import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as options from "../lib/workbook-report-options.ts";
import * as reporting from "../lib/workspace-reporting.ts";
import { openRecord, sealRecord } from "../lib/workspace-db-codec.ts";
import { csvFile } from "../lib/csv-file.ts";

const archive = reporting.reportingArchive.parse({
  version: 1,
  sourceSha256: "f".repeat(64),
  reportYear: "2026",
  awardedClips: 3,
  honoraria: [
    {
      "Kontrakt-ID": "Show-A",
      Spilledato: "2026-06-30",
      Musikernavn: "Fictional Performer",
      "CPR/CVR": "310200-0000",
      "ID-type": "CPR",
      Honorar: 1250,
      "Betalt beløb": 1125.5,
      Udbetalingsdato: "2026-07-07",
      "Indkomstperiode fra": "2026-06-30",
      "Indkomstperiode til": "2026-06-30",
      "SE-nr. til eIndkomst": "01234567",
      Betalingstype: "B-indkomst",
      Kontrolstatus: "Godkendt",
      Indberetningsstatus: "Afventer",
      "Honorarklip godkendt": 0.5,
      "Køn (selvoplyst)": "Kvinde",
      Bemærkninger: "=1+2",
    },
    { "Kontrakt-ID": "Show-A", Honorar: 500, "Betalt beløb": null, Musikernavn: "Fictional Unpaid" },
    { "Kontrakt-ID": "Show-B", Honorar: 700, "Betalt beløb": 0, Musikernavn: "Fictional Zero" },
  ],
  concerts: [
    {
      "Kontrakt-ID": "Show-A", Spilledato: "2026-06-30", Bandnavn: "Fictional Act", Spillested: "Fictional Venue",
      Billetpris: 0, Entréindtægt: null, "Antal musikere": 2, Afholdt: "Ja", "Honorarklip godkendt": 1,
    },
    { "Kontrakt-ID": "Show-B", Spilledato: "2025-07-01", Afholdt: "Nej", "Honorarklip godkendt": 1 },
  ],
});

test("archived reporting maps the source fields and preserves review, payment and clip semantics", () => {
  const csv = (report: options.WorkbookReport) => reporting.archivedReportCsv(archive, report, "2026");
  assert.deepEqual(reporting.reportingArchiveSummary(archive), { year: "2026", years: ["2026", "2025"], honoraria: 3, concerts: 2 });
  assert.match(csv("skat-monthly"), /"2026-07";"Fictional Performer";"310200-0000";"1125,50";"2026-07-07";"2026-06-30";"2026-06-30";"01234567";"Afventer";"Show-A"/);
  assert.match(csv("skat-annual"), /"310200-0000";"Fictional Performer";"1125,50"/);
  for (const report of ["kk-first-half", "kk-annual"] as const) {
    assert.match(csv(report), /"30\.06";"Fictional Act – Fictional Venue";"0,00";"";"1125,50";"2";"1";"562,75"/);
    assert.equal(csv(report).trimEnd().split("\r\n").length, 2);
  }
  assert.match(csv("honorarium-clips"), /"Godkendte klip";"2"\r\n"Resterende klip";"1"/);
  assert.match(csv("honorarium-clips"), /"Klip – kvinder";"0,5"/);
  assert.match(csv("accountant"), /"500,00";""/);
  assert.match(csv("accountant"), /"700,00";"0,00"/);
  assert.match(csv("accountant"), /"'=1\+2"/);
});

test("reporting archive is encrypted and tied to the venue", () => {
  const key = Buffer.alloc(32, 3);
  const envelope = sealRecord(archive, key, reporting.reportingContext("venue-one"));
  assert.doesNotMatch(JSON.stringify(envelope), /Fictional|310200/);
  assert.deepEqual(openRecord(envelope, key, reporting.reportingContext("venue-one")), archive);
  assert.throws(() => openRecord(envelope, key, reporting.reportingContext("venue-two")));
});

test("workbook reports require login, keep identifiers out of summaries and audit before download", async () => {
  let signedIn = false;
  let demo = false;
  let auditFailure = false;
  let reads = 0;
  let audit: unknown[] = [];
  class RequestError extends Error {
    readonly status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  }
  const modules: Record<string, unknown> = {
    "@/lib/csv-file": { csvFile },
    "@/lib/workbook-report-options": options,
    "@/lib/workspace-postgres": { postgresWorkspaceEnabled: () => true },
    "@/lib/workspace-reporting": {
      ...reporting,
      readReportingArchive: async () => { reads++; return archive; },
      recordReportExport: async (...args: unknown[]) => {
        if (auditFailure) throw new Error();
        audit = args;
      },
    },
    "@/lib/server": {
      admin: async () => { if (!signedIn) throw new RequestError("Sign in", 401); },
      demoEnabled: () => demo,
      fail: (error: unknown) => Response.json({}, { status: error instanceof RequestError ? error.status : 502 }),
      json: (body: unknown) => Response.json(body),
      RequestError,
    },
  };
  const path = new URL("../app/api/workspace-reporting/route.ts", import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exported = {} as { GET: (req: Request) => Promise<Response> };
  runInNewContext(outputText, { exports: exported, require: (name: string) => modules[name], URL, Response });
  const request = (query = "", headers = {}) =>
    exported.GET(new Request("https://example.test/api/workspace-reporting" + query, { headers }));

  assert.equal((await request()).status, 401);
  assert.equal(reads, 0);
  signedIn = true;
  demo = true;
  assert.equal((await request()).status, 404);
  demo = false;
  assert.equal((await request("?report=accountant", { "Sec-Fetch-Site": "cross-site" })).status, 403);
  assert.equal((await request("?report=skat-monthly&year=2026&year=2025")).status, 400);
  assert.equal((await request("?report=constructor")).status, 400);
  assert.equal(reads, 0);
  const summary = await request();
  assert.equal(summary.status, 200);
  assert.doesNotMatch(await summary.text(), /Fictional|310200/);
  assert.deepEqual(audit, []);
  auditFailure = true;
  assert.equal((await request("?report=accountant")).status, 502);
  auditFailure = false;
  const exportResult = await request("?report=skat-monthly&year=2026");
  assert.equal(exportResult.status, 200);
  assert.equal(exportResult.headers.get("Cache-Control"), "private, no-store");
  assert.equal(exportResult.headers.get("Content-Disposition"), 'attachment; filename="stagebook-archive-skat-monthly-2026.csv"');
  assert.match(await exportResult.text(), /Fictional Performer/);
  assert.deepEqual(audit, ["skat-monthly", "2026"]);
});
