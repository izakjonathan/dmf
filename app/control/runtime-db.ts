import "server-only";

type Query = {query: string; params: string[]};
function configuration() {
 if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "stagebook-control-m1") throw new Error("Control runtime disabled");
 const connection = process.env.CONTROL_DATABASE_URL;
 if (!connection) throw new Error("Control runtime unavailable");
 const url = new URL(connection);
 if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname.endsWith(".neon.tech") || url.port || decodeURIComponent(url.username) !== "stagebook_control_runtime") throw new Error("Invalid runtime configuration");
 return {connection, endpoint: "https://" + url.hostname + "/sql"};
}
async function transaction(queries: Query[]) {
 const {connection, endpoint} = configuration();
 const response = await fetch(endpoint, {
  method: "POST",
  headers: {"Content-Type":"application/json","Neon-Connection-String":connection,"Neon-Raw-Text-Output":"true","Neon-Array-Mode":"true","Neon-Batch-Isolation-Level":"ReadCommitted","Neon-Batch-Read-Only":"true"},
  body: JSON.stringify({queries}), cache:"no-store", redirect:"error", signal:AbortSignal.timeout(20000)
 });
 if (!response.ok) throw new Error("Control transaction failed");
 const result = await response.json();
 if (!Array.isArray(result.results) || result.results.length !== queries.length) throw new Error("Unexpected transaction response");
 return result.results;
}
// Fixed read-only test. No browser-supplied SQL or identity accepted.
// Authenticated directory operations must be added only after session verification.
export async function verifyAnonymousDirectoryDenial(): Promise<boolean> {
 const results = await transaction([
  {query:"SET LOCAL ROLE control_directory",params:[]},
  {query:"SELECT set_config('stagebook.actor','',true), set_config('stagebook.venue','',true)",params:[]},
  {query:"SELECT current_user = 'control_directory' AND NOT EXISTS (SELECT 1 FROM stagebook_control.memberships) AND NOT EXISTS (SELECT 1 FROM stagebook_control.musicians) AND NOT EXISTS (SELECT 1 FROM stagebook_control.bands) AND NOT EXISTS (SELECT 1 FROM stagebook_control.band_members)",params:[]}
 ]);
 return ["t","true"].includes(String(results[2]?.rows?.[0]?.[0]));
}
