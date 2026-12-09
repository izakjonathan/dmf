"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { controlAuth } from "./auth";

const email = z.string().trim().email().max(254);
const credentials = z.object({ email, password: z.string().min(1).max(1024) });

export async function sendControlLink(_message: string, form: FormData) {
  const auth = controlAuth();
  if (!auth) return "Control sign-in is unavailable.";
  const address = email.safeParse(form.get("email"));
  if (!address.success) return "Enter your email address.";
  const origin = URL.parse((await headers()).get("origin") || "");
  if (origin?.protocol !== "https:" || origin.port || origin.username || origin.password ||
      ![process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL].includes(origin.hostname)) {
    return "Open the Control development preview and try again.";
  }
  const returnTo = new URL("/control/auth/callback", origin).href;
  const sent = "If this email has an account, check its inbox for a sign-in link. Open the link in this same browser.";
  try {
    const { error } = await auth.signIn.magicLink({ email: address.data, callbackURL: returnTo, errorCallbackURL: returnTo });
    if (error?.status === 404 || error?.code === "USER_NOT_FOUND") return sent;
    if (error?.status === 429) return "Please wait a minute before requesting another link.";
    if (error) return "Could not request a sign-in link. Check that this preview is trusted and Magic Link is enabled in Neon.";
    return sent;
  } catch {
    return "Could not request a sign-in link. Try again shortly.";
  }
}

export async function signInControl(_message: string, form: FormData) {
  const auth = controlAuth();
  if (!auth) return "Control sign-in is unavailable.";
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return "Enter your email and password.";
  try {
    const { error } = await auth.signIn.email({ ...parsed.data, rememberMe: false });
    if (error) return error.status >= 500 ? "Control sign-in is unavailable. Try again shortly." : "Could not sign in with those details.";
  } catch {
    return "Control sign-in is unavailable. Try again shortly.";
  }
  redirect("/control");
}

export async function signOutControl() {
  const auth = controlAuth();
  if (auth) {
    try {
      const { error } = await auth.signOut();
      if (error && error.status !== 401) return "Could not sign out. Try again.";
    } catch {
      return "Could not sign out. Try again.";
    }
  }
  redirect("/control");
}
