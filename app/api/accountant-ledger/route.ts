import { z } from "zod";
import { accountantLedgerCsv } from "@/lib/accountant-ledger";
import { admin, fail, readState, RequestError } from "@/lib/server";

const query = z.object({
  year: z.string().regex(/^(19|20)\d{2}$/),
  month: z.string().regex(/^(0[1-9]|1[0-2])$/).optional(),
}).strict();

/** The accountant ledger (CSV) for a payment year or month, from payments recorded in Stagebook. */
export async function GET(req: Request) {
  try {
    await admin();
    const site = req.headers.get("Sec-Fetch-Site");
    if (site === "cross-site" || site === "same-site")
      throw new RequestError("Open reports from Stagebook Control.", 403);
    const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!parsed.success) throw new RequestError("Choose a payment year, and optionally a month.");
    const { year, month } = parsed.data;
    const csv = accountantLedgerCsv(await readState(), { year, month });
    const filename = ["stagebook-accountant-ledger", year, month].filter(Boolean).join("-") + ".csv";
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
