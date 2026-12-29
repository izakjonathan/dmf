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
import { empty, type SignedContract, type Workspace } from "./model";
import { demoEnabled, demoSecret, demoOperation, publicTestEnabled } from "./demo-store";
import { runPublicTestOperation } from "./public-test-store";
import { postgresWorkspaceEnabled, postgresWorkspaceOperation } from "./workspace-postgres";
import { WorkspaceDatabaseError, type operationalDatabase } from "./workspace-db";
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
    process.env.STAGEBOOK_PAYOUT_KEY && process.env.STAGEBOOK_BOOKING_SIGNING_SECRET && process.env.SETUP_TOKEN && process.env.AUTH_SECRET
  ) : demoEnabled();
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
/** Notes an unexpected error in the log: its kind and the place in the code. Never its text, which can hold private details. */
export function noteError(error: unknown) {
  const { name = "Unknown", stack = "", code } = (error instanceof Error ? error : {}) as { name?: string; stack?: string; code?: unknown };
  const at = stack.split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 4).map((line) => line.trim());
  console.error("Stagebook error:", name, typeof code === "string" ? code : "", at.join(" < "));
}
export function fail(error: unknown) {
  if (error instanceof ZodError)
    return json({ error: error.issues[0]?.message }, 400);
  if (error instanceof RequestError || error instanceof WorkspaceDatabaseError)
    return json({ error: error.message, ...(error.code && { code: error.code }) }, error.status);
  noteError(error);
  return json(
    {
      error:
        "The request could not be completed. Try again.",
    },
    502,
  );
}
export { withConflictRetry } from "./conflict-retry";
type Delivery = { state: Workspace; delivery: { sent: number; failed: number; issues?: string[] } } & MailContinuation;
type Results = {
  metadata: { initialized: boolean };
  read: { state: Workspace; unchanged?: false } | { state?: undefined; unchanged: true };
  write: { state: Workspace };
  createBooking: { state: Workspace };
  ticketSales: { state: Workspace };
  bookingMail: Delivery;
  emailContracts: Delivery;
  contractView: { contract: SignedContract | null };
  sensitiveView: { records: SensitiveRecord[] };
  auditView: object;
};
type SensitiveRecord = Awaited<ReturnType<ReturnType<typeof operationalDatabase>["sensitiveView"]>>["records"][number];

/** Every read and write of the workspace: the database, or the in-memory test workspace. */
export async function workspaceOperation<Action extends keyof Results>(action: Action, data: object = {}): Promise<Results[Action]> {
  if (!configured()) throw new RequestError("The workspace is unavailable. Check its configuration.", 503);
  if (postgresWorkspaceEnabled())
    return await postgresWorkspaceOperation(action, data, id => appOrigin() + "/b/" + bookingToken(id)) as Results[Action];
  const run = (store?: { state: Workspace }) =>
    demoOperation(action, data, (id) => appOrigin() + "/b/" + bookingToken(id), store);
  const result = publicTestEnabled() ? await runPublicTestOperation(run) : run();
  if ("error" in result) {
    if (result.error === "CONFLICT")
      throw new RequestError("The test workspace has a newer change. Refresh and try again.", 409);
    if (result.error === "BOOKING_INPUT") throw new RequestError("Choose a current test booking.");
  }
  return result as unknown as Results[Action];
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
  const raw = invite.bookingId ? bookingContractToken(invite.id) : paymentSigningToken(invite.id);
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
    const result = await workspaceOperation("emailContracts", { links });
    continueDatabaseMail(result);
    return result;
  } catch (error) {
    continueDatabaseMail({ morePending: true, resumeAfterSeconds: 30 });
    throw error;
  }
}

export async function readState(): Promise<Workspace> {
  return (await workspaceOperation("read")).state ?? empty();
}
export async function metadata(): Promise<{ initialized: boolean }> {
  return workspaceOperation("metadata");
}
export async function writeState(
  state: Workspace,
) {
  const next = { ...state, revision: state.revision + 1 };
  const saved = await workspaceOperation("write", {
    state: next,
    expected: state.revision,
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
/** Bar sales and the result of a night. Everyone shares one login today, so this is the same check; a manager role goes here. */
export async function manager() {
  await admin();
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
    throw new RequestError("This link doesn’t work. Check that you opened all of it, or ask the venue for a new one.", 404);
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
  if (!postgresWorkspaceEnabled()) return { mail: "test" };
  const { workspaceMailConfigured } = await import("./workspace-db-mail");
  return { mail: workspaceMailConfigured() ? "configured" : "missing" };
}


function activeBookingSigningKey() {
  return demoEnabled() && !postgresWorkspaceEnabled() ? testSigningSecret() : process.env.STAGEBOOK_BOOKING_SIGNING_SECRET!;
}

export function bookingToken(id: string) {
  return bookingLinkToken(activeBookingSigningKey(), "booking", id);
}

export function bookingTokenMatches(id: string, raw: string) {
  return acceptsBookingLink(id, raw, activeBookingSigningKey());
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
    const result = await workspaceOperation("bookingMail", { bookingId });
    continueDatabaseMail(result, bookingId);
    return result;
  } catch (error) {
    continueDatabaseMail({ morePending: true, resumeAfterSeconds: 30 }, bookingId);
    throw error;
  }
}
