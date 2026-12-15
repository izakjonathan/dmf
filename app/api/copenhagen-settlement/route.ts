import { z } from "zod";
import { admin, configured, fail, json, RequestError, sameOrigin } from "@/lib/server";
import { operationalDatabase } from "@/lib/workspace-db";
import { postgresWorkspaceEnabled } from "@/lib/workspace-postgres";
import {
  caseDetails, copenhagenWorkbookData, concertDetails, saveCopenhagenCase, saveCopenhagenConcert,
  SettlementError, settlementPeriod, settlementView, settlementYear,
} from "@/lib/copenhagen-settlement";
import { copenhagenWorkbookFilename, makeCopenhagenWorkbook } from "@/lib/copenhagen-xlsx";
import { programmeHtml, programmeRows } from "@/lib/concert-programme";

const id = z.string().uuid();
const revision = z.number().safe().int().nonnegative();
const actions = z.discriminatedUnion("action", [
  z.object({ action: z.literal("case"), revision, caseId: id.optional(), details: caseDetails }),
  z.object({ action: z.literal("concert"), revision, caseId: id, bookingId: id, details: concertDetails }),
  z.object({ action: z.literal("exclude"), revision, caseId: id, bookingId: id }),
]);

async function database() {
  if (!postgresWorkspaceEnabled()) throw new RequestError("Copenhagen settlement requires the database workspace.", 404);
  await admin();
  if (!configured()) throw new RequestError("The database workspace configuration is incomplete.", 503);
  return operationalDatabase();
}

function failSettlement(error: unknown) {
  return error instanceof SettlementError ? json({ error: error.message }, error.status) : fail(error);
}

export async function GET(req: Request) {
  try {
    const db = await database();
    const site = req.headers.get("Sec-Fetch-Site");
    if (site === "cross-site" || site === "same-site")
      throw new RequestError("Open reports from Stagebook Control.", 403);
    const params = new URL(req.url).searchParams;
    if ([...params.keys()].some(key => !["year", "case", "workbook", "programme"].includes(key) || params.getAll(key).length !== 1))
      throw new RequestError("Choose a grant case and reporting year.");
    const year = settlementYear.parse(params.get("year"));
    const caseId = params.has("case") ? id.parse(params.get("case")) : undefined;
    const period = params.has("workbook") ? settlementPeriod.parse(params.get("workbook")) : undefined;
    const { state } = await db.current();
    if (params.has("programme")) {
      const programme = settlementPeriod.parse(params.get("programme"));
      const grant = state.copenhagenCases?.find(item => item.year === year && item.id === caseId);
      const html = programmeHtml({
        venue: grant?.venueName || state.venue.legalName || state.venue.name, address: state.venue.address,
        year, period: programme, caseNumber: grant?.caseNumber, rows: programmeRows(state, year, programme, grant),
      });
      return new Response(html, {
        headers: {
          "Cache-Control": "private, no-store",
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    if (!period) return json(settlementView(state, year, caseId));
    const grant = state.copenhagenCases?.find(item => item.year === year && item.id === caseId);
    if (!grant) throw new RequestError("Choose a saved grant case.", 404);
    const file = await makeCopenhagenWorkbook(copenhagenWorkbookData(state, grant, period));
    return new Response(new Uint8Array(file), {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${copenhagenWorkbookFilename(year, period)}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (issue) {
    return failSettlement(issue);
  }
}

export async function POST(req: Request) {
  try {
    const db = await database();
    sameOrigin(req);
    const input = actions.parse(await req.json());
    const { state } = await db.current();
    if (input.revision !== state.revision)
      throw new RequestError("Stagebook changed while this page was open. Check the refreshed records before retrying.", 409);

    let year: string;
    let caseId: string;
    if (input.action === "case") {
      year = input.details.year;
      caseId = saveCopenhagenCase(state, input.details, input.caseId);
    } else {
      const grant = state.copenhagenCases?.find(item => item.id === input.caseId);
      if (!grant) throw new RequestError("The grant case was not found.", 404);
      ({ year, id: caseId } = grant);
      if (input.action === "concert") saveCopenhagenConcert(state, grant, input.bookingId, input.details);
      else {
        if (!Object.hasOwn(grant.concerts, input.bookingId)) throw new RequestError("Concert review not found.", 404);
        delete grant.concerts[input.bookingId];
      }
    }
    const previous = state.revision++;
    return json(settlementView(await db.write(state, previous), year, caseId));
  } catch (issue) {
    return failSettlement(issue);
  }
}
