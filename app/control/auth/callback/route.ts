import { NEON_AUTH_SESSION_COOKIE_NAME, parseSetCookies } from "@neondatabase/auth/server";
import { NextRequest, NextResponse } from "next/server";
import { controlAuth } from "../../auth";
import { controlProductionOrigin } from "../../environment";

export async function GET(request: NextRequest) {
  const auth = controlAuth();
  const headers = { "Cache-Control": "private, no-store" };
  const productionOrigin = controlProductionOrigin();
  if (!auth || (productionOrigin && request.headers.get("host") !== new URL(productionOrigin).host)) return new Response(null, { status: 404, headers });

  const destination = new URL("/control", productionOrigin || request.url);
  try {
    // The SDK exchanges the verifier only when the browser has its challenge cookie.
    const result = await auth.middleware({ loginUrl: "/control" })(request);
    const cookies = result.headers.getSetCookie();
    const session = cookies.flatMap(parseSetCookies).find(cookie => cookie.name === NEON_AUTH_SESSION_COOKIE_NAME && cookie.value);
    if (session) {
      const response = NextResponse.redirect(destination, { status: 303, headers });
      for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
      return response;
    }
  } catch {
    // A failed exchange returns a fresh login screen without echoing the verifier.
  }
  destination.searchParams.set("link", "expired");
  return NextResponse.redirect(destination, { status: 303, headers });
}
