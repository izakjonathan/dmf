export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function check(): Promise<string> {
 if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "stagebook-control-m1") return "Disabled outside the Control development branch.";
 const connection = process.env.DATABASE_URL;
 if (!connection) return "Database configuration missing.";
 try {
  const url = new URL(connection);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname.endsWith(".neon.tech") || url.port) return "Unsupported database configuration.";
  const response = await fetch("https://" + url.hostname + "/sql", {
   method: "POST",
   headers: {"Content-Type":"application/json","Neon-Connection-String":connection,"Neon-Raw-Text-Output":"true","Neon-Array-Mode":"true"},
   body: JSON.stringify({query:"SELECT 1 AS connectivity_check",params:[]}),
   cache:"no-store", redirect:"error", signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) return "Database connection failed.";
  const result = await response.json();
  return String(result?.rows?.[0]?.[0]) === "1" ? "Database connection verified." : "Unexpected database response.";
 } catch { return "Database connection failed."; }
}
export default async function DatabaseCheck() {
 const status = await check();
 return <main style={{padding:32}}><h1>Stagebook Control — database diagnostic</h1><p>{status}</p><p>Read-only connectivity check. No records are read or changed.</p></main>;
}
