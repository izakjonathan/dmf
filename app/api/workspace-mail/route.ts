import { dispatchDatabaseMail, queueDatabaseReminders } from "@/lib/workspace-db-mail";
import { verifyIcloudMail } from "@/lib/workspace-icloud-mail";
import { appOrigin, bookingContractToken, bookingToken, equals, fail, json } from "@/lib/server";

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (process.env.STAGEBOOK_STORAGE !== "postgres" || !secret ||
      !equals(req.headers.get("authorization") ?? "", "Bearer " + secret))
    return new Response(null, { status: 404 });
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
