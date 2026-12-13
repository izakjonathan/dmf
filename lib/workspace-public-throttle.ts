import { createHmac } from "node:crypto";
import { workspaceDatabase } from "./workspace-db-http.ts";
import { clientAddress } from "./workspace-login-throttle.ts";

const database = () => workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");

// Counts one request against a fixed window for this client and route scope.
// Returns true when the request is within the limit, false when it is over, and
// null when the client address cannot be determined.
export async function allowPublicRequest(headers: Headers, scope: string, limit: number, windowSeconds: number) {
  const client = clientAddress(headers);
  if (!client || !process.env.AUTH_SECRET) return null;
  const key = createHmac("sha256", process.env.AUTH_SECRET).update(JSON.stringify(["stagebook-public", scope, client])).digest("hex");
  const rows = await database()(
    `INSERT INTO stagebook_workspace.public_throttle AS throttle (venue_id, request_key, window_ends_at, hits)
     VALUES (stagebook_workspace.venue(), $1, now() + make_interval(secs => $3::int), 1)
     ON CONFLICT (venue_id, request_key) DO UPDATE SET
       hits = CASE WHEN throttle.window_ends_at <= now() THEN 1 ELSE throttle.hits + 1 END,
       window_ends_at = CASE WHEN throttle.window_ends_at <= now() THEN excluded.window_ends_at ELSE throttle.window_ends_at END
     WHERE throttle.window_ends_at <= now() OR throttle.hits < $2::int
     RETURNING hits`,
    [key, limit, windowSeconds],
  );
  return rows.length > 0;
}

export async function cleanExpiredPublicRequests() {
  await database()("DELETE FROM stagebook_workspace.public_throttle WHERE window_ends_at <= now()");
}
