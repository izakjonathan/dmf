import "server-only";

export function controlDevelopment() {
  return process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "stagebook-control-m1";
}
