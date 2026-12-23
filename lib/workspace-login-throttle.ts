import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { workspaceDatabase } from "./workspace-db-http.ts";

const throttleDatabase = () => workspaceDatabase(process.env.STAGEBOOK_WORKSPACE_DATABASE_URL, "runtime");

export function clientAddress(headers: Headers) {
  const candidates = [
    headers.get("x-vercel-forwarded-for")?.split(",")[0].trim(),
    headers.get("x-real-ip")?.trim(),
  ];
  return process.env.VERCEL ? candidates.find(value => value && isIP(value)) : "local";
}

export async function allowDatabaseLogin(headers: Headers, action: "login" | "setup" | "account") {
  const client = clientAddress(headers);
  if (!client || !process.env.AUTH_SECRET) return null;
  const key = createHmac("sha256", process.env.AUTH_SECRET).update(JSON.stringify(["stagebook-login", action, client])).digest("hex");
  const rows = await throttleDatabase()(
    `INSERT INTO stagebook_workspace.login_throttle AS throttle (venue_id, request_key, expires_at, attempts)
     VALUES (stagebook_workspace.venue(), $1, now() + interval '15 minutes', 1)
     ON CONFLICT (venue_id, request_key) DO UPDATE SET
       attempts = CASE WHEN throttle.expires_at <= now() THEN 1 ELSE throttle.attempts + 1 END,
       expires_at = CASE WHEN throttle.expires_at <= now() THEN excluded.expires_at ELSE throttle.expires_at END
     WHERE throttle.expires_at <= now() OR throttle.attempts < $2
     RETURNING attempts`,
    [key, action === "setup" ? 6 : 12],
  );
  return rows.length > 0;
}

export async function cleanExpiredLoginAttempts() {
  await throttleDatabase()("DELETE FROM stagebook_workspace.login_throttle WHERE expires_at <= now()");
}
