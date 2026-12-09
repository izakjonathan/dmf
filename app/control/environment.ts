import "server-only";

export function controlDevelopment() {
  return process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "stagebook-control-m1";
}

export function controlProductionOrigin() {
  if (process.env.VERCEL_ENV !== "production") return null;
  const value = process.env.CONTROL_PUBLIC_ORIGIN;
  const url = value && URL.parse(value);
  return url && url.protocol === "https:" && !url.port && value === url.origin ? url.origin : null;
}

export function controlAvailable() {
  return controlDevelopment() || Boolean(controlProductionOrigin());
}

export function controlLinkOrigin(value: string) {
  const origin = URL.parse(value);
  if (origin?.protocol !== "https:" || value !== origin.origin || origin.port) return null;
  if (controlDevelopment()) {
    return [process.env.VERCEL_BRANCH_URL, process.env.VERCEL_URL].includes(origin.hostname) ? origin.origin : null;
  }
  return origin.origin === controlProductionOrigin() ? origin.origin : null;
}
