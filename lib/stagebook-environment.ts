export const productionStagebookOrigin = "https://dmf-eta.vercel.app";
type Environment = Record<string, string | undefined>;

export function stagebookEnvironment(env: Environment = process.env) {
  const mode = env.STAGEBOOK_ENVIRONMENT || "production";
  const value = env.STAGEBOOK_APP_ORIGIN?.trim() || "";
  const origin = value.replace(/\/$/, "").toLowerCase();
  const valid = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(origin);

  if (mode === "staging") {
    if (!valid || origin === productionStagebookOrigin)
      throw Error("Set STAGEBOOK_APP_ORIGIN to a separate HTTPS staging origin.");
    return { origin, staging: true };
  }

  if (mode !== "production" || env.VERCEL_ENV === "preview" ||
      (value && origin !== productionStagebookOrigin))
    throw Error("Configure a separate Stagebook staging origin for this environment.");
  return { origin: productionStagebookOrigin, staging: false };
}

export function stagebookRequestPrefix(kind: "workbook" | "sheet-approval",
  env: Environment = process.env) {
  const target = stagebookEnvironment(env);
  const scope = kind === "workbook" ? "" : "stagebook-sheet-approval:";
  return (target.staging ? "stagebook-staging:" + target.origin + ":" : "") + scope;
}
