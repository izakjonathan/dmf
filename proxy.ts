import { NextRequest, NextResponse } from "next/server";

/** The retired Google Apps Script adapter is not published once the database workspace is active. */
export function proxy(_request: NextRequest) {
  return process.env.STAGEBOOK_STORAGE === "postgres" ? new NextResponse(null, { status: 404 }) : NextResponse.next();
}

export const config = { matcher: ["/Code.gs"] };
