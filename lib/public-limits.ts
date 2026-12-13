import { allowPublicRequest } from "./workspace-public-throttle.ts";
import { RequestError } from "./server";

// Limits public (unauthenticated) routes per client address when the PostgreSQL
// workspace is active. A route that can send email passes strict = true, so it
// refuses the request when the client cannot be identified or the limit store is
// unavailable. Ordinary page loads fail open, because a limiter outage should not
// lock musicians out of their own booking.
export async function limitPublic(req: Request, scope: string, limit: number, windowSeconds: number, strict = false) {
  if (process.env.STAGEBOOK_STORAGE !== "postgres") return;
  let allowed: boolean | null;
  try {
    allowed = await allowPublicRequest(req.headers, scope, limit, windowSeconds);
  } catch {
    allowed = strict ? null : true;
  }
  if (allowed === false) throw new RequestError("Too many requests. Wait a few minutes and try again.", 429);
  if (allowed === null && strict) throw new RequestError("This request is temporarily unavailable. Try again shortly.", 503);
}
