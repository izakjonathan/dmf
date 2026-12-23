import { copyDirectory } from "@/app/control/workbook-directory";
import { backupConfigured, backupWorkspace } from "@/lib/workspace-backup";
import { cleanExpiredLoginAttempts } from "@/lib/workspace-login-throttle";
import { cleanExpiredPublicRequests } from "@/lib/workspace-public-throttle";
import { dispatchDatabaseMail, queueDatabaseReminders } from "@/lib/workspace-db-mail";
import { icloudMailConfig, sendIcloudMail, verifyIcloudMail } from "@/lib/workspace-icloud-mail";
import { appOrigin, bookingToken, continueDatabaseMail, equals, fail, json, paymentSigningPath } from "@/lib/server";

import { publishMailWake } from "@/lib/workspace-mail-queue";

export const maxDuration = 60;

function schedulerAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  return process.env.STAGEBOOK_STORAGE === "postgres" && Boolean(secret) &&
    equals(req.headers.get("authorization") ?? "", "Bearer " + secret);
}

/** The daily copy. A failure is reported by email, because nobody would otherwise notice until a copy is needed. */
async function dailyBackup() {
  if (process.env.VERCEL_ENV !== "production" || !backupConfigured()) return "off";
  const report = async (what: string, error: unknown, subject: string, text: string) => {
    console.error(what, error instanceof Error ? error.message : "unknown error");
    const sender = icloudMailConfig();
    if (sender) await sendIcloudMail({ to: sender.address, subject,
      text: text + "\n\nStagebook tries again tomorrow morning. If you get this email two days in a row, the backup needs to be looked at." }).catch(() => undefined);
  };
  // The directory is a database of its own. When it is slow or down, the bookings are still backed up.
  let missing: unknown, timer: ReturnType<typeof setTimeout> | undefined;
  const directory = await Promise.race([copyDirectory(), new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Error("The directory took too long to answer.")), 8000);
  })]).catch(error => { missing = error ?? Error("unknown error"); return null; }).finally(() => clearTimeout(timer));
  try {
    await backupWorkspace(new Date(), directory);
  } catch (error) {
    await report("Stagebook backup failed:", error, "Stagebook could not save today’s backup",
      "The daily backup of Stagebook failed. Your bookings are not affected, but today has no new copy.");
    return "failed";
  }
  if (!missing) return "saved";
  await report("Stagebook directory backup failed:", missing, "Today’s Stagebook backup has no musician directory",
    "Today’s backup has your bookings, contracts and payments, but the musician directory could not be read.");
  return "saved without the directory";
}

export async function GET(req: Request) {
  if (!schedulerAuthorized(req)) return new Response(null, { status: 404 });
  const checkMode = new URL(req.url).searchParams.get("check");
  if (checkMode === "queue") {
    try {
      await publishMailWake("probe");
      return json({ accepted: true }, 202);
    } catch {
      return json({ accepted: false }, 503);
    }
  }
  if (checkMode === "1") {
    if (process.env.STAGEBOOK_MAIL_PROVIDER !== "icloud") return new Response(null, { status: 404 });
    const check = await verifyIcloudMail();
    return json(check, check.authenticated ? 200 : 503);
  }
  const backup = await dailyBackup();
  try {
    await queueDatabaseReminders({
      booking: id => appOrigin() + "/b/" + bookingToken(id),
      contract: invite => appOrigin() + paymentSigningPath(invite),
    });
    const result = await dispatchDatabaseMail(undefined, { maxSteps: 24, maxMs: 35_000 });
    continueDatabaseMail(result);
    await cleanExpiredLoginAttempts().catch(() => undefined);
    await cleanExpiredPublicRequests().catch(() => undefined);
    return json({ ...result.delivery, backup, morePending: result.morePending });
  } catch (error) {
    continueDatabaseMail({ morePending: true, resumeAfterSeconds: 30 });
    return fail(error);
  }
}


export async function POST(req: Request) {
  if (!schedulerAuthorized(req) || process.env.VERCEL_ENV !== "production" ||
      process.env.STAGEBOOK_MAIL_PROVIDER !== "icloud") return new Response(null, { status: 404 });
  const reference = req.headers.get("x-stagebook-mail-test") ?? "";
  if (!/^[a-f0-9]{12}$/.test(reference)) return json({ error: "A test reference is required." }, 400);
  const sender = icloudMailConfig();
  if (!sender) return json({ status: "unconfigured" }, 503);
  const delivery = await sendIcloudMail({
    to: sender.address,
    subject: "Stagebook delivery test " + reference,
    text: "This is a test of Stagebook’s production mail sender. No booking or artist information is included.",
  });
  return json({ status: delivery.status }, delivery.status === "sent" ? 200 : 503);
}
