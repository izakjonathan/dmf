import "server-only";

/** A preview that runs on made-up bookings only (STAGEBOOK_DEMO=1). It never opens a stored workspace, and never applies in production. */
function controlSample() {
  return process.env.VERCEL_ENV === "preview" && process.env.STAGEBOOK_DEMO === "1" && process.env.STAGEBOOK_STORAGE !== "postgres";
}

export function controlProductionOrigin() {
  if (process.env.VERCEL_ENV !== "production") return null;
  const value = process.env.CONTROL_PUBLIC_ORIGIN;
  const url = value && URL.parse(value);
  return url && url.protocol === "https:" && !url.port && value === url.origin ? url.origin : null;
}

export function controlAvailable() {
  return controlSample() || Boolean(controlProductionOrigin());
}
