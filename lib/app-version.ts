/** The server names its version with every answer to the desk, and the page carries the one it was built from. */
export const versionHeader = "X-Stagebook-Version";
export const builtVersion = process.env.VERCEL_GIT_COMMIT_SHA || "local";

const triedKey = "stagebook-version-tried";
let newest = "";

/** Remembers which version answered. */
export const noteVersion = (answer: Response) => { newest = answer.headers.get(versionHeader) ?? newest; };

/**
 * A window that has been open for days still runs the version it was opened with. When the server has a newer one,
 * this opens `path` with a real page load, which brings the new version, and says so. Once for each version,
 * so a page that comes back unchanged is never loaded in a circle.
 */
export function openInNewVersion(path: string) {
  const own = (window as { stagebookVersion?: string }).stagebookVersion;
  if (!own || !newest || newest === own) return false;
  try {
    if (sessionStorage.getItem(triedKey) === newest) return false;
    sessionStorage.setItem(triedKey, newest);
  } catch { return false; }
  window.location.assign(path);
  return true;
}
