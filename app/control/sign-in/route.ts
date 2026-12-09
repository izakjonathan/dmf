import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { controlFormAuth } from "../auth";
import { controlLinkOrigin } from "../environment";
import { controlCodeEmail, controlCodeCookie } from "../sign-in-state";

const otp = z.string().trim().regex(/^\d{6}$/);
const headers = { "Cache-Control": "private, no-store" };
const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/control", maxAge: 15 * 60 } as const;

export async function POST(request: Request) {
  const origin = controlLinkOrigin("https://" + (request.headers.get("host") || ""));
  if (!origin) return new Response(null, { status: 404, headers });
  const supplied = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  // Some browser form submissions omit Origin or send null with no-referrer.
  if ((site && site !== "same-origin") || (supplied !== origin && !(site === "same-origin" && (!supplied || supplied === "null")))) {
    return new Response(null, { status: 403, headers });
  }
  const redirect = (query = "") => NextResponse.redirect(new URL("/control" + query, origin), { status: 303, headers });
  const form = await request.formData().catch(() => null);
  const auth = await controlFormAuth(request.headers, origin);
  if (!form || !auth) return redirect("?error=unavailable");
  const jar = await cookies();
  const pending = controlCodeEmail.safeParse(jar.get(controlCodeCookie)?.value);
  const intent = form.get("intent");
  if (intent === "verify") {
    if (!pending.success) return redirect("?error=expired");
    const code = otp.safeParse(form.get("otp"));
    if (!code.success) return redirect("?step=code&error=invalid");
    try {
      const { data, error } = await auth.signIn.emailOtp({ email: pending.data, otp: code.data });
      if (error?.status === 429) return redirect("?step=code&error=slow");
      if (error && error.status >= 500) return redirect("?step=code&error=unavailable");
      if (error || !data?.user) return redirect("?step=code&error=invalid");
      jar.set(controlCodeCookie, "", { ...cookieOptions, maxAge: 0 });
    } catch { return redirect("?step=code&error=unavailable"); }
    return redirect();
  }
  if (intent !== "send" && intent !== "resend") return redirect();
  const address = intent === "resend" ? pending : controlCodeEmail.safeParse(form.get("email"));
  if (!address.success) return redirect(intent === "resend" ? "?error=expired" : "?error=email");
  const retryStep = intent === "resend" ? "?step=code&error=" : "?error=";
  try {
    const { error } = await auth.emailOtp.sendVerificationOtp({ email: address.data, type: "sign-in" });
    if (error?.status === 429) return redirect(retryStep + "slow");
    if (error) return redirect(retryStep + "unavailable");
    jar.set(controlCodeCookie, address.data, cookieOptions);
  } catch { return redirect(retryStep + "unavailable"); }
  return redirect("?step=code");
}
