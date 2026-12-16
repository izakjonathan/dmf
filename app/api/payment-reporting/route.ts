import { createHash } from "node:crypto";
import { z } from "zod";
import { admin, configured, fail, json, RequestError, sameOrigin } from "@/lib/server";
import { today } from "@/lib/model";
import { operationalDatabase } from "@/lib/workspace-db";
import { postgresWorkspaceEnabled } from "@/lib/workspace-postgres";
import {
  filingSelection, makeReviewedFiling, PaymentReportingError, paymentReportingView,
  receiptInput, saveFilingReceipt, saveTaxReview, taxReviewInput,
} from "@/lib/payment-reporting";

const id = z.string().uuid();
const revision = z.number().safe().int().nonnegative();
const cprs = z.array(z.object({ id, cpr: z.string().regex(/^\d{6}-?\d{4}$/, "Enter a ten-digit CPR number.") })).max(250).default([]);
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("review"), revision, paymentId: id, review: taxReviewInput }),
  z.object({ action: z.literal("receipt"), revision, batchId: id, receipt: receiptInput }),
  z.object({ action: z.literal("discard"), revision, batchId: id, neverUploaded: z.literal(true) }),
  z.object({ action: z.literal("prepare"), revision, paymentIds: z.array(id).min(1).max(250),
    mode: z.enum(["T", "P"]), verified: z.literal(true), reporter: z.string().trim().max(12), cprs }),
  z.object({ action: z.literal("download"), batchId: id, verified: z.literal(true), cprs }),
]);

async function reportingDatabase() {
  if (!postgresWorkspaceEnabled()) throw new RequestError("Database payment reporting is unavailable.", 404);
  await admin();
  if (!configured()) throw new RequestError("The database workspace configuration is incomplete.", 503);
  return operationalDatabase();
}

function reportingError(error: unknown) {
  return error instanceof PaymentReportingError ? json({ error: error.message }, error.status) : fail(error);
}

export async function GET(req: Request) {
  try {
    const db = await reportingDatabase();
    const site = req.headers.get("Sec-Fetch-Site");
    if (site === "cross-site" || site === "same-site")
      throw new RequestError("Open reports from Stagebook Control.", 403);
    return json(paymentReportingView((await db.current()).state));
  } catch (issue) {
    return reportingError(issue);
  }
}

export async function POST(req: Request) {
  try {
    const db = await reportingDatabase();
    sameOrigin(req);
    const input = action.parse(await req.json());
    const { state, venue } = await db.current();
    const date = today();
    const now = new Date().toISOString();
    if ("revision" in input && input.revision !== state.revision)
      throw new RequestError("Stagebook changed while this page was open. Review the refreshed records before retrying.", 409);

    const batches = state.paymentReporting?.batches ?? [];
    const existing = "batchId" in input ? batches.find(batch => batch.id === input.batchId) : undefined;
    if ("batchId" in input && !existing) throw new RequestError("Batch not found.", 404);

    async function commit() {
      const expected = state.revision++;
      return await db.write(state, expected);
    }
    if (input.action === "review") {
      saveTaxReview(state, input.paymentId, input.review, date, now);
      return json(paymentReportingView(await commit()));
    }
    if (input.action === "receipt" && existing) {
      saveFilingReceipt(state, existing, input.receipt, date, now);
      return json(paymentReportingView(await commit()));
    }
    if (input.action === "discard" && existing) {
      if (existing.receipt || existing.discardedAt) throw new RequestError("This batch is already resolved.", 409);
      existing.discardedAt = now;
      return json(paymentReportingView(await commit()));
    }
    if (input.action !== "prepare" && input.action !== "download")
      throw new RequestError("Payment reporting action is unavailable.");
    if (existing?.receipt || existing?.discardedAt)
      throw new RequestError("Use the original file and recorded receipt to reconcile this resolved batch.", 409);

    const mode = input.action === "prepare" ? input.mode : "P";
    const paymentIds = input.action === "prepare" ? input.paymentIds : existing!.paymentIds;
    const reporter = existing?.reporter ?? (input.action === "prepare" ? input.reporter : "");
    const attempt = existing?.id ?? (mode === "P" ? crypto.randomUUID() : "");
    const selection = filingSelection(state, paymentIds, date, existing);
    const manualCprs = new Map(input.cprs.map(({ id, cpr }) => [id, cpr]));
    if (manualCprs.size !== input.cprs.length || input.cprs.some(entry => !paymentIds.includes(entry.id)))
      throw new RequestError("An entered CPR does not match the selected payments.");
    const savedCprs = await db.reportingCprs(state, venue, selection.entries
      .filter(({ payment, cvr }) => !cvr && !manualCprs.has(payment.id)).map(({ payment }) => payment));
    const file = await makeReviewedFiling({ selection, savedCprs, manualCprs, reporter, mode, today: date, attempt });
    const checksum = createHash("sha256").update(file.csv).digest("hex");

    if (existing) {
      if (!(await db.read(state.revision)).unchanged)
        throw new RequestError("Stagebook changed while the file was being prepared. Review the refreshed batch before retrying.", 409);
      if (existing.checksum !== checksum || existing.batch !== file.batch)
        throw new RequestError("The verified file details have changed. Reconcile this batch with the original file before proceeding.", 409);
    } else if (mode === "P") {
      state.paymentReporting!.batches.push({
        id: attempt, batch: file.batch, checksum, paymentIds, month: selection.month, venue: selection.venue,
        payer: selection.payer, reporter, createdAt: now,
      });
      // Persist the reservation before making the file available to the browser.
      await commit();
    }

    return new Response(file.csv, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "text/csv; charset=iso-8859-1",
        "Content-Disposition": `attachment; filename="eindkomst-${selection.month}-${mode === "T" ? "test" : "production"}-${file.batch}.csv"`,
        "X-Content-Type-Options": "nosniff",
        "X-Stagebook-Batch": file.batch,
      },
    });
  } catch (issue) {
    return reportingError(issue);
  }
}
