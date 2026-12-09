"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { controlAuth } from "./auth";

const email = z.string().trim().email().max(254);
const credentials = z.object({ email, password: z.string().min(1).max(1024) });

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
