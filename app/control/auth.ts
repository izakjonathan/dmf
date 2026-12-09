import "server-only";
import { createNeonAuth } from "@neondatabase/auth/next/server";
import {
  createAuthServer, extractNeonAuthCookies, NEON_AUTH_SESSION_COOKIE_NAME,
  parseCookieValue, resolveNeonAuthLogging,
} from "@neondatabase/auth/server";
import { cookies, headers } from "next/headers";
import { controlAvailable, controlDevelopment } from "./environment";

function configuration() {
  if (!controlAvailable()) return null;
  const preview = controlDevelopment();
  const baseUrl = preview ? process.env.NEON_AUTH_BASE_URL : process.env.CONTROL_AUTH_BASE_URL;
  const secret = preview ? process.env.NEON_AUTH_COOKIE_SECRET : process.env.CONTROL_AUTH_COOKIE_SECRET;
  if (!baseUrl || !secret || secret.length < 32) return null;
  const url = URL.parse(baseUrl);
  if (url?.protocol !== "https:" || !url.hostname.endsWith(".neon.tech") || url.username || url.password || url.port) return null;
  return { baseUrl, secret };
}

export const controlAuthConfigured = () => Boolean(configuration());

export function controlAuth() {
  const config = configuration();
  if (!config) return null;
  return createNeonAuth({ baseUrl: config.baseUrl, cookies: { secret: config.secret, sameSite: "lax" }, logLevel: "silent" });
}

export async function controlFormAuth(request: Headers, origin: string) {
  const config = configuration();
  if (!config) return null;
  const jar = await cookies();
  return createAuthServer({
    baseUrl: config.baseUrl,
    cookieSecret: config.secret,
    log: resolveNeonAuthLogging({ logLevel: "silent" }),
    context: () => ({
      getCookies: () => extractNeonAuthCookies(request),
      setCookie: (name, value, options) => { jar.set(name, value, options); },
      getHeader: name => request.get(name),
      getOrigin: () => origin,
      getFramework: () => "nextjs",
    }),
  });
}

export async function controlActor(): Promise<string | null> {
  const config = configuration();
  if (!config) return null;
  const request = await headers();
  const cookies = extractNeonAuthCookies(request);
  if (!parseCookieValue(cookies, NEON_AUTH_SESSION_COOKIE_NAME)) return null;
  const auth = createAuthServer({
    baseUrl: config.baseUrl,
    cookieSecret: config.secret,
    log: resolveNeonAuthLogging({ logLevel: "silent" }),
    context: () => ({
      getCookies: () => cookies,
      // Session checks from Server Components cannot write cookies. Sign-in and
      // sign-out use the official Next adapter in server actions for cookie changes.
      setCookie() {},
      getHeader: name => request.get(name),
      getOrigin: () => request.get("origin") || URL.parse(request.get("referer") || "")?.origin || "",
      getFramework: () => "nextjs",
    }),
  });
  // SDK 0.7 compares disableCookieCache to the string "true" internally.
  const options = { query: { disableCookieCache: "true", disableRefresh: true } } as unknown as Parameters<typeof auth.getSession>[0];
  const { data, error } = await auth.getSession(options);
  if (error) {
    if (error.status === 401 || error.status === 403) return null;
    throw new Error("Control session unavailable");
  }
  const user = data?.user;
  const session = data?.session;
  return typeof user?.id === "string" && user.id.length > 0 && session?.userId === user.id &&
    new Date(session.expiresAt).getTime() > Date.now() ? user.id : null;
}
