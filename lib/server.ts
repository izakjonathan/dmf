import { after } from "next/server";
import { acceptsBookingLink, bookingLinkToken } from "./booking-link-keys";
import {
  createHmac,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { cookies } from "next/headers";
import { ZodError } from "zod";
import { empty, type Workspace } from "./model";
import { demoEnabled, demoSecret, demoSheets, publicTestEnabled } from "./demo-store";
import { runPublicTestOperation } from "./public-test-store";
import { postgresWorkspaceEnabled, postgresWorkspaceOperation } from "./workspace-postgres";
import { WorkspaceDatabaseError } from "./workspace-db";
import { continueMailWork, type MailContinuation } from "./workspace-mail-queue";

export { demoEnabled };

function testSigningSecret() {
  if (!publicTestEnabled()) return demoSecret();
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new RequestError("The public test workspace is unavailable.", 503);
  return sign("stagebook-public-test-signing-v1", secret);
}

export function appOrigin() {
  const value = process.env.STAGEBOOK_APP_ORIGIN;
  if (!value) return demoEnabled() && !publicTestEnabled() ? "http://localhost:3000" : "https://dmf-eta.vercel.app";
  if (!/^https:\/\/[a-z0-9.-]+(?::[0-9]+)?$/i.test(value))
    throw new RequestError("Check the configured Stagebook HTTPS origin.", 503);
  return value;
}

export const configured = () =>
  postgresWorkspaceEnabled() ? Boolean(
    process.env.STAGEBOOK_WORKSPACE_DATABASE_URL && process.env.STAGEBOOK_WORKSPACE_KEY &&
    process.env.STAGEBOOK_PAYOUT_KEY && bookingSigningSecret() && process.env.SETUP_TOKEN && process.env.AUTH_SECRET
  ) : demoEnabled() || Boolean(
    // Production never falls back to the Google adapter by accident. A deployment that
    // is still on Google must say so with STAGEBOOK_ALLOW_GOOGLE=1.
    (process.env.VERCEL_ENV !== "production" || process.env.STAGEBOOK_ALLOW_GOOGLE === "1") &&
      process.env.GOOGLE_SCRIPT_URL &&
      process.env.GOOGLE_SCRIPT_SECRET &&
      process.env.AUTH_SECRET &&
      process.env.SETUP_TOKEN,
  );
export const spreadsheet = () =>
  !postgresWorkspaceEnabled() && !demoEnabled() && /^[\w-]+$/.test(process.env.GOOGLE_SPREADSHEET_ID || "")
    ? "https://docs.google.com/spreadsheets/d/" +
      process.env.GOOGLE_SPREADSHEET_ID +
      "/edit"
    : null;
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("hex");
export function equals(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));
}
const sign = (body: string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("hex");
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code?: string,
  ) {
    super(message);
  }
}
export function sameOrigin(req: Request) {
  const url = new URL(req.url);
  const protocol = process.env.VERCEL ? "https:" : url.protocol;
  const host = req.headers.get("host") ?? url.host;
  const origin = req.headers.get("origin");
  if (origin !== protocol + "//" + host && !(demoEnabled() && origin === appOrigin()))
    throw new RequestError("Invalid request origin.", 403);
}
export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...headers },
  });
export function fail(error: unknown) {
  if (error instanceof ZodError)
    return json({ error: error.issues[0]?.message }, 400);
  if (error instanceof RequestError || error instanceof WorkspaceDatabaseError)
    return json({ error: error.message, ...(error.code && { code: error.code }) }, error.status);
  return json(
    {
      error:
        postgresWorkspaceEnabled() ? "The database request could not be completed. Try again."
          : "The request could not be completed. Check the Google Sheet connection and try again.",
    },
    502,
  );
}
export { withConflictRetry } from "./conflict-retry";
export async function sheets(action: string, data: object = {}) {
  if (!configured())
    throw new RequestError(postgresWorkspaceEnabled() ? "The database workspace is unavailable." : "Connect the Google Sheet first.", 503);
  if (postgresWorkspaceEnabled()) {
    return postgresWorkspaceOperation(action, data, id => appOrigin() + "/b/" + bookingToken(id));
  }
  if (demoEnabled()) {
    const run = (store?: { state: Workspace }) =>
      demoSheets(action, data, (id) => appOrigin() + "/b/" + bookingToken(id), store);
    const result = publicTestEnabled() ? await runPublicTestOperation(run) : run();
    if ("error" in result) {
      if (result.error === "CONFLICT")
        throw new RequestError("The test workspace has a newer change. Refresh and try again.", 409);
      if (result.error === "BOOKING_INPUT") throw new RequestError("Choose a current test booking.");
    }
    return { ...result, ok: true };
  }
  const endpoint = process.env.GOOGLE_SCRIPT_URL!;
  if (
    !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)
  )
    throw new RequestError("Check the Google Apps Script deployment URL.", 503);
  // Keep the signed payload byte-for-byte identical across Apps Script and Node.
  const body = JSON.stringify({
    action,
    timestamp: Date.now(),
    ...data,
  }).replace(
    /[^\x00-\x7f]/g,
    (character) =>
      "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify({
      body,
      signature: sign(body, process.env.GOOGLE_SCRIPT_SECRET!),
    }),
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok)
    throw new RequestError(
      "Google Sheets is unavailable. Check the integration settings.",
      503,
    );
  const result = await response.json();
  if (result.error === "BUSY")
    throw new RequestError(
      "Stagebook is syncing. Wait a moment, then try again.",
      409,
      "WORKSPACE_BUSY",
    );
  if (result.error === "CONFLICT")
    throw new RequestError(
      "The sheet has a newer change. Refresh and try again.",
      409,
    );
  if (!result.ok && result.error === "BOOKING_SOURCE_CHANGED")
    throw new RequestError(
      "The booking row changed or has an issue. Sync the booking and review it again.",
      409,
    );
  if (!result.ok && result.error === "BOOKING_INPUT")
    throw new RequestError(
      result.message || "Check the booking fields and try again.",
    );
  if (action === "contractView" && result.ok === false && !result.error)
    throw new RequestError("Update the Apps Script adapter to open contracts in one call.", 503, "CONTRACT_VIEW_UNSUPPORTED");
  if (!result.ok && result.error === "BOOKING_SAVE_FAILED")
    throw new RequestError("Google Sheets could not confirm the save. Retry the same booking or check the Bookings tab.", 503);
  if (!result.ok && ["createBooking", "ticketSales"].includes(action))
    throw new RequestError(
      "Update the existing Apps Script deployment to enable booking and ticket entry.",
      503,
    );
  if (!result.ok && action === "sheetBookingReview")
    throw new RequestError(
      "Update the existing Apps Script deployment before signing from Sheets.",
      503,
    );
  if (!result.ok && action === "emailContracts")
    throw new RequestError(
      result.error === "MAIL_STATUS_UNAVAILABLE"
        ? "Google couldn’t save the email status. Retry the existing signing request or copy its link."
        : "The deployed Apps Script didn’t report email status. Update Code.gs and deploy a new version of the existing web app.",
      503,
    );
  if (!result.ok && (action === "syncBookings" || action === "bookingMail"))
    throw new RequestError(
      "Update Code.gs in Apps Script, deploy a new version and run setupBookingAutomation to enable bookings.",
      503,
    );
  if (!result.ok)
    throw new RequestError(
      action === "write"
        ? "Google Sheets could not save this change. Check the latest Apps Script execution."
        : "Google Sheets rejected the request. Check the script deployment and secret.",
      503,
    );
  return result;
}
export function registrationToken(id: string) {
  return sign("stagebook-registration:" + id, demoEnabled() ? testSigningSecret() : process.env.AUTH_SECRET!);
}

export function bookingSigningCredentials(id: string) {
  const raw = bookingContractToken(id);
  return { hash: hash(raw), url: appOrigin() + "/register/" + raw };
}

export function bookingReceiptUrl(id: string) {
  return (
    appOrigin() + "/register/" +
    bookingToken("receipt:" + id) +
    "?receipt=1"
  );
}

export function paymentSigningToken(id: string) {
  return sign("stagebook-payment-contract:" + id, demoEnabled() ? testSigningSecret() : process.env.AUTH_SECRET!);
}

export function paymentSigningPath(invite: {
  id: string;
  hash: string;
  bookingId?: string;
}) {
  const current = invite.bookingId ? bookingContractToken(invite.id) : paymentSigningToken(invite.id);
  const oldKey = invite.bookingId && legacyBookingSigningSecret();
  const raw = oldKey && !equals(hash(current), invite.hash)
    ? bookingLinkToken(oldKey, "booking-contract", invite.id)
    : current;
  if (!equals(hash(raw), invite.hash))
    throw new RequestError(
      "This link was issued with a previous signing key. Use the original link.",
      409,
    );
  return "/register/" + raw;
}

export async function sendContractEmails(
  invites: Array<{ id: string; hash: string }>,
): Promise<{
  state: Workspace;
  delivery: { sent: number; failed: number; issues?: string[] };
}> {
  const links = invites.map((invite) => ({ id: invite.id, url: appOrigin() + paymentSigningPath(invite) }));
  try {
    const result = await sheets("emailContracts", { links });
    continueDatabaseMail(result);
    return result;
  } catch (error) {
    continueDatabaseMail({ morePending: true, resumeAfterSeconds: 30 });
    throw error;
  }
}

export async function readState(): Promise<Workspace> {
  return (await sheets("read")).state ?? empty();
}
export async function metadata(): Promise<{ initialized: boolean }> {
  return sheets("metadata");
}
export async function writeState(
  state: Workspace,
  options: {
    sheetBookingId?: string;
    sheetBookingIds?: string[];
    actor?: "staff";
  } = {},
) {
  const next = { ...state, revision: state.revision + 1 };
  const saved = await sheets("write", {
    state: next,
    expected: state.revision,
    ...options,
  });
  return (saved.state as Workspace | undefined) ?? next;
}
const cookieName = "stagebook_session";
/** What a session was issued for. It changes with the password and when other devices are signed out. */
const sessionVersion = (auth: Workspace["auth"]) =>
  hash("session:" + (auth?.passwordHash ?? "") + ":" + (auth?.sessions ?? "")).slice(0, 32);
// Reading the stored version for every request would cost a second database trip, so it is kept briefly.
// A session that does not match is always checked against the stored version. An ended one can last this long.
let knownVersion: { value: string; at: number } | undefined;
async function sessionCurrent(version: string) {
  if (knownVersion?.value === version && Date.now() - knownVersion.at < 30_000) return true;
  const value = sessionVersion((await readState()).auth);
  knownVersion = { value, at: Date.now() };
  return value === version;
}
export async function admin() {
  if (demoEnabled()) return;
  const session = (await cookies()).get(cookieName)?.value;
  const secret = process.env.AUTH_SECRET;
  const [body, signature] = session?.split(".") ?? [];
  if (!secret || !body || !signature || !equals(signature, sign(body, secret)))
    throw new RequestError("Sign in to access your venue.", 401);
  const [until, , version] = body.split(":");
  const expires = Number(until);
  if (!Number.isSafeInteger(expires) || expires < Date.now() || !version || !(await sessionCurrent(version)))
    throw new RequestError("Sign in again.", 401);
}
export async function openSession(state: Workspace) {
  const version = sessionVersion(state.auth);
  knownVersion = { value: version, at: Date.now() };
  const body = String(Date.now() + 8 * 3600000) + ":" + token() + ":" + version;
  (await cookies()).set(
    cookieName,
    body + "." + sign(body, process.env.AUTH_SECRET!),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 8 * 3600,
    },
  );
}
export async function closeSession() {
  (await cookies()).delete(cookieName);
}
export function passwordHash(value: string, salt = token()) {
  return salt + ":" + scryptSync(value, salt, 64).toString("hex");
}
export function verifyPassword(value: string, stored: string) {
  return equals(passwordHash(value, stored.split(":")[0]), stored);
}
export function findInvite(state: Workspace, raw: string) {
  if (!/^[a-f0-9]{64}$/.test(raw))
    throw new RequestError("This registration link is invalid.", 404);
  const invite = state.invites.find(
    (item) =>
      item.hash === hash(raw) &&
      !item.revoked &&
      item.expiresAt > new Date().toISOString(),
  );
  if (!invite)
    throw new RequestError(
      "This link has expired. Ask the venue for a new one.",
      404,
    );
  return invite;
}

export async function probeContractEmail() {
  if (postgresWorkspaceEnabled()) {
    const { workspaceMailConfigured } = await import("./workspace-db-mail");
    return { mail: workspaceMailConfigured() ? "database-configured" : "database-unavailable" };
  }
  if (demoEnabled()) return { mail: "test" };
  const deployment =
    process.env.GOOGLE_SCRIPT_URL?.match(/\/([\w-]+)\/exec$/)?.[1].slice(-8);
  try {
    const result = await sheets("health");
    return {
      deployment,
      version: result.version,
      scheduled: result.scheduled,
      onEdit: result.onEdit,
      quota: result.quota,
      mail:
        result.quota === null
          ? "permission"
          : result.quota === 0
            ? "quota"
            : "connected",
    };
  } catch {
    return { deployment, mail: "unavailable" };
  }
}

function bookingSigningSecret() {
  // The database workspace has its own link-signing key and no longer falls back to the
  // Google adapter secret: one secret that authenticates the data adapter must not also
  // mint public links. GOOGLE_SCRIPT_SECRET is kept only to accept links issued earlier
  // (see legacyBookingSigningSecret). Without the new key the workspace reports itself as
  // not configured.
  return postgresWorkspaceEnabled()
    ? process.env.STAGEBOOK_BOOKING_SIGNING_SECRET
    : process.env.GOOGLE_SCRIPT_SECRET;
}
function legacyBookingSigningSecret() {
  return postgresWorkspaceEnabled() && process.env.STAGEBOOK_BOOKING_SIGNING_SECRET
    ? process.env.GOOGLE_SCRIPT_SECRET
    : undefined;
}

function activeBookingSigningKey() {
  return demoEnabled() && !postgresWorkspaceEnabled() ? testSigningSecret() : bookingSigningSecret()!;
}

export function bookingToken(id: string) {
  return bookingLinkToken(activeBookingSigningKey(), "booking", id);
}

export function bookingTokenMatches(id: string, raw: string, keyVersion?: 2) {
  if (keyVersion === 2 && postgresWorkspaceEnabled() && !process.env.STAGEBOOK_BOOKING_SIGNING_SECRET) return false;
  return acceptsBookingLink(id, raw, activeBookingSigningKey(), keyVersion === 2 ? undefined : legacyBookingSigningSecret());
}

export function bookingContractToken(id: string) {
  return bookingLinkToken(activeBookingSigningKey(), "booking-contract", id);
}
export function continueDatabaseMail(plan: MailContinuation, bookingId?: string) {
  if (!postgresWorkspaceEnabled() || !plan.morePending) return;
  after(async () => {
    try {
      await continueMailWork(plan, bookingId);
    } catch { /* Leave the recorded status for the scheduled worker or staff. */ }
  });
}

export async function dispatchBookingMail(bookingId?: string) {
  try {
    const result = await sheets("bookingMail", postgresWorkspaceEnabled() ? { bookingId } : {});
    continueDatabaseMail(result, bookingId);
    return result;
  } catch (error) {
    continueDatabaseMail({ morePending: true, resumeAfterSeconds: 30 }, bookingId);
    throw error;
  }
}
