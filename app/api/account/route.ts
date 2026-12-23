import { z } from "zod";
import { admin, demoEnabled, fail, json, openSession, passwordHash, readState, RequestError, sameOrigin, token, verifyPassword, withConflictRetry, writeState } from "@/lib/server";
import { lastBackup } from "@/lib/workspace-backup";
import { allowDatabaseLogin } from "@/lib/workspace-login-throttle";

export const maxDuration = 60;

const input = z.object({
  action: z.enum(["password", "signOutOthers"]),
  current: z.string().min(1, "Enter your current password.").max(200),
  next: z.string().min(12, "Use at least 12 characters.").max(200).optional(),
});

export async function GET() {
  try {
    await admin();
    if (demoEnabled()) return json({ demo: true, backup: null });
    const { auth } = await readState();
    // An unreachable file store must not hide the password form.
    const backup = await lastBackup().catch(() => ({ at: null, copies: 0, unavailable: true }));
    return json({ email: auth?.email, backup });
  } catch (error) {
    return fail(error);
  }
}

async function change(req: Request) {
  try {
    sameOrigin(req);
    await admin();
    if (demoEnabled()) throw new RequestError("This test workspace does not use accounts.", 409);
    const data = input.parse(await req.json());
    const state = await readState();
    if (!state.auth || !verifyPassword(data.current, state.auth.passwordHash))
      throw new RequestError("Your current password is incorrect.", 403);
    if (data.action === "password") {
      if (!data.next) throw new RequestError("Enter a new password.");
      if (data.next === data.current) throw new RequestError("Choose a password that differs from the current one.");
      state.auth.passwordHash = passwordHash(data.next);
    }
    // Every session carries this value, so a new one ends all of them. This device gets a fresh session.
    state.auth.sessions = token();
    const saved = await writeState(state);
    await openSession(saved);
    return json({ message: data.action === "password"
      ? "Password changed. Other devices are signed out." : "Other devices are signed out." });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request) {
  if (process.env.STAGEBOOK_STORAGE === "postgres") {
    try {
      const allowed = await allowDatabaseLogin(req.headers, "account");
      if (allowed === null) throw new RequestError("Try again shortly.", 503);
      if (!allowed) throw new RequestError("Too many attempts. Try again in 15 minutes.", 429);
    } catch (error) {
      return fail(error);
    }
  }
  return withConflictRetry(req, change);
}
