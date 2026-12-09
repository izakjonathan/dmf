import {verifyAnonymousDirectoryDenial} from "../runtime-db";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function AccessCheck() {
 let status = "Disabled outside Control development.";
 if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "stagebook-control-m1") {
  try { status = await verifyAnonymousDirectoryDenial() ? "Anonymous directory access denied as expected." : "Access check failed."; }
  catch { status = "Transaction verification failed."; }
 }
 return <main style={{padding:32}}><h1>Stagebook Control — access diagnostic</h1><p>{status}</p><p>Read-only test. No application records are displayed or modified.</p></main>;
}
