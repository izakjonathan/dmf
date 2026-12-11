import { dispatchDatabaseMail, queueDatabaseReminders } from "@/lib/workspace-db-mail";
import { appOrigin, bookingContractToken, bookingToken, equals, fail, json } from "@/lib/server";

export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (process.env.STAGEBOOK_STORAGE !== "postgres" || !secret ||
      !equals(req.headers.get("authorization") ?? "", "Bearer " + secret))
    return new Response(null, { status: 404 });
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
