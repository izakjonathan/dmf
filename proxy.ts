import { NextRequest, NextResponse } from "next/server";

// Only the Control branch hostname is meant to be reached without the Vercel gate.
export function proxy(request: NextRequest) {
  const { hostname, pathname } = request.nextUrl;
  // The retired Google Apps Script adapter is not published once the database workspace is active.
  if (pathname === "/Code.gs" && process.env.STAGEBOOK_STORAGE === "postgres") return new NextResponse(null, { status: 404 });
  if (process.env.VERCEL_ENV !== "preview" ||
      process.env.VERCEL_GIT_COMMIT_REF !== "stagebook-control-m1" ||
      hostname !== process.env.VERCEL_BRANCH_URL) return NextResponse.next();

  if (pathname === "/") return NextResponse.redirect(new URL("/control", request.url));
  if (pathname === "/control" || pathname === "/control/directory" || pathname === "/control/auth/callback" || pathname === "/control/sign-in") {
    return NextResponse.next();
  }
  return new NextResponse(null, { status: 404 });
}

export const config = {
  matcher: ["/((?!_next/static/|theme\\.css$|icon\\.png$|apple-icon\\.png$).*)"],
};
