import { dispatchDatabaseMail, queueDatabaseReminders } from "@/lib/workspace-db-mail";
import { icloudMailConfig, sendIcloudMail, verifyIcloudMail } from "@/lib/workspace-icloud-mail";
import { appOrigin, bookingContractToken, bookingToken, equals, fail, json } from "@/lib/server";

export const maxDuration = 60;

function schedulerAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  return process.env.STAGEBOOK_STORAGE === "postgres" && Boolean(secret) &&
    equals(req.headers.get("authorization") ?? "", "Bearer " + secret);
}

export async function GET(req: Request) {
  if (!schedulerAuthorized(req)) return new Response(null, { status: 404 });
  if (new URL(req.url).searchParams.get("check") === "1") {
    if (process.env.STAGEBOOK_MAIL_PROVIDER !== "icloud") return new Response(null, { status: 404 });
    const check = await verifyIcloudMail();
    return json(check, check.authenticated ? 200 : 503);
  }
  try {
    await queueDatabaseReminders({
      booking: id => appOrigin() + "/b/" + bookingToken(id),
      contract: id => appOrigin() + "/register/" + bookingContractToken(id),
    });
    return json((await dispatchDatabaseMail()).delivery);
  } catch (error) {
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
