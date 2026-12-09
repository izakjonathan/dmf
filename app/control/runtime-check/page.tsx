export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function check(): Promise<string> {
 if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "stagebook-control-m1") return "Disabled outside Control development.";
 const connection = process.env.CONTROL_DATABASE_URL;
 if (!connection) return "Restricted connection missing.";
 let stage = "URL parsing";
 try {
  const url = new URL(connection);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname.endsWith(".neon.tech") || url.port || decodeURIComponent(url.username) !== "stagebook_control_runtime") return "Invalid restricted connection configuration.";
  const request = async (query: string) => fetch("https://" + url.hostname + "/sql", {
   method:"POST", headers:{"Content-Type":"application/json","Neon-Connection-String":connection,"Neon-Raw-Text-Output":"true","Neon-Array-Mode":"true"},
   body:JSON.stringify({query,params:[]}),
   cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)
  });
  stage = "HTTP login probe";
  const probe = await request("SELECT current_user");
  if (!probe.ok) {
   const error = await probe.json().catch(() => ({}));
   const code = error?.code;
   return code === "28P01" ? "Password authentication failed." : code === "28000" ? "Login authorization failed." : code === "3D000" ? "Database name not found." : "Connection probe failed (HTTP " + probe.status + ").";
  }
  stage = "Login response parsing";
  const identity = await probe.json();
  if (identity?.rows?.[0]?.[0] !== "stagebook_control_runtime") return "Unexpected database identity.";
  stage = "Permission probe";
  const response = await request("SELECT rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit) AND pg_has_role(current_user, 'control_directory', 'MEMBER') AND NOT EXISTS (SELECT 1 FROM pg_roles p WHERE p.rolname NOT IN ('stagebook_control_runtime','control_directory') AND pg_has_role(current_user,p.oid,'MEMBER')) FROM pg_roles WHERE rolname=current_user");
  if (!response.ok) return "Login verified; permission query failed.";
  const result = await response.json();
  return ["t","true"].includes(String(result?.rows?.[0]?.[0])) ? "Restricted runtime connection verified." : "Login verified; runtime role checks failed.";
 } catch (error) {
  const e = error as {name?: string; cause?: {code?: string}};
  const allowed = ["ENOTFOUND","EAI_AGAIN","ECONNRESET","ECONNREFUSED","ETIMEDOUT","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_SOCKET","ERR_INVALID_URL","ERR_INVALID_CHAR"];
  const code = e?.cause?.code;
  const kind = e?.name === "TimeoutError" || e?.name === "AbortError" ? "timeout" : code && allowed.includes(code) ? code : e?.name === "TypeError" ? "type or transport error" : "unexpected exception";
  return stage + ": " + kind + ".";
 }
}
export default async function RuntimeCheck() {
 return <main style={{padding:32}}><h1>Stagebook Control — runtime diagnostic</h1><p>{await check()}</p><p>No application records are accessed or modified.</p></main>;
}
