"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { controlAuth } from "./auth";
import { controlLinkOrigin } from "./environment";

const email = z.string().trim().email().max(254);
const credentials = z.object({ email, password: z.string().min(1).max(1024) });

type CodeRequest = { email: string; message: string };
const codeCredentials = z.object({ email, otp: z.string().trim().regex(/^\d{6}$/) });

export async function sendControlCode(_state: CodeRequest, form: FormData): Promise<CodeRequest> {
  const auth = controlAuth();
  if (!auth || !controlLinkOrigin((await headers()).get("origin") || "")) {
    return { email: "", message: "Open the Stagebook Control link for this environment and try again." };
  }
  const address = email.safeParse(form.get("email"));
  if (!address.success) return { email: "", message: "Enter your email address." };
  try {
    const { error } = await auth.emailOtp.sendVerificationOtp({ email: address.data, type: "sign-in" });
    if (error?.status === 429) return { email: address.data, message: "Please wait a minute before requesting another code." };
    if (error) return { email: "", message: "Could not request a code. Try again shortly." };
    return { email: address.data, message: "If this email has an account, check its inbox for a six-digit code." };
  } catch {
    return { email: "", message: "Could not request a code. Try again shortly." };
  }
}

export async function confirmControlCode(_message: string, form: FormData) {
  const auth = controlAuth();
  if (!auth || !controlLinkOrigin((await headers()).get("origin") || "")) {
    return "Open the Stagebook Control link for this environment and try again.";
  }
  const parsed = codeCredentials.safeParse({ email: form.get("email"), otp: form.get("otp") });
  if (!parsed.success) return "Enter the six-digit code from your email.";
  try {
    const { data, error } = await auth.signIn.emailOtp(parsed.data);
    if (error?.status === 429) return "Too many attempts. Request a new code in a minute.";
    if (error && error.status >= 500) return "Control sign-in is unavailable. Try again shortly.";
    if (error || !data?.user) return "The code is incorrect or expired. Try again or request a new code.";
  } catch {
    return "Control sign-in is unavailable. Try again shortly.";
  }
  redirect("/control");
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
