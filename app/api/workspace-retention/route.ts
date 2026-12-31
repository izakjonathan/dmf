import { equals, fail, json } from "@/lib/server";
import { anonymizeWorkspace, workspaceRetentionPlan } from "@/lib/workspace-retention";
import { workspaceDatabase } from "@/lib/workspace-db-http";
import { openRecord, sealRecord, stateContext, workspaceEncryptionKeys } from "@/lib/workspace-db-codec";
import { deleteBandPhotos } from "@/lib/band-photo";
import { today } from "@/lib/basics";
import type { Workspace } from "@/lib/model";

export const maxDuration = 60;

async function retention(req: Request, apply: boolean) {
  const secret = process.env.STAGEBOOK_RETENTION_SECRET;
  if (process.env.STAGEBOOK_STORAGE !== "postgres" || !secret ||
      !equals(req.headers.get("authorization") ?? "", "Bearer " + secret))
    return new Response(null, { status: 404 });
  try {
    const years = Number(process.env.STAGEBOOK_RETENTION_YEARS ?? 5);
    if (!Number.isInteger(years) || years < 1 || years > 100)
      return json({ error: "Retention years must be a whole number between 1 and 100." }, 503);
    const query = workspaceDatabase(process.env.STAGEBOOK_RETENTION_DATABASE_URL, "retention");
    const keys = workspaceEncryptionKeys();
    const [row] = await query(
      "SELECT venue_id, revision, envelope FROM stagebook_workspace.state WHERE venue_id=stagebook_workspace.venue()");
    if (!row?.[0] || !row[2]) return json({ error: "No workspace is mapped for retention." }, 503);
    const [venue, storedRevision, envelope] = row;
    const revision = Number(storedRevision);
    const workspace = openRecord<Workspace>(JSON.parse(envelope), keys.workspaceRing, stateContext(venue, revision));
    if (workspace.revision !== revision) throw Error("Workspace revision did not match.");
    const plan = workspaceRetentionPlan(workspace, Number(today().slice(0, 4)) - years);
    const execute = apply && process.env.STAGEBOOK_RETENTION_ENABLED === "1";
    if (!execute || !plan.ids.size) return json({ dryRun: !execute, counts: plan.counts });
    const photos = (workspace.bookings ?? []).filter(booking => plan.bookings.has(booking.id)).map(booking => booking.photo);
    const retained = anonymizeWorkspace(workspace, plan, new Date().toISOString());
    retained.revision++;
    const sealed = sealRecord(retained, keys.workspace, stateContext(venue, retained.revision));
    const [updated] = await query("SELECT stagebook_workspace.commit_retention($1, $2::jsonb, $3::jsonb)",
      [revision, JSON.stringify(sealed), JSON.stringify([...plan.ids])]);
    if (!updated || !["t", "true"].includes(updated[0] ?? ""))
      return json({ error: "The workspace changed. Rerun the retention check." }, 409);
    try { await deleteBandPhotos(photos); } catch { console.error("Stagebook could not delete the pictures of archived bookings"); }
    return json({ dryRun: false, counts: plan.counts });
  } catch (issue) {
    return fail(issue);
  }
}

export const GET = (req: Request) => retention(req, false);
export const POST = (req: Request) => retention(req, true);
