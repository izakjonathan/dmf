type Query = (sql: string, params?: unknown[]) => Promise<(string | null)[][]>;

export function workspaceDatabase(connection: string | undefined, purpose: "runtime" | "seed" | "retention"): Query {
  const url = connection && URL.parse(connection);
  const username = url && decodeURIComponent(url.username);
  const login = new RegExp("^stagebook_workspace_" + purpose + "_[a-z0-9_]+$");
  if (!url || !username || !login.test(username) || !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname.endsWith(".neon.tech") || url.port || !url.password) throw Error("A restricted Neon workspace connection is required.");
  return async (query, params = []) => {
    const response = await fetch("https://" + url.hostname + "/sql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": connection!,
        "Neon-Raw-Text-Output": "true",
        "Neon-Array-Mode": "true",
      },
      body: JSON.stringify({ query, params }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw Error("Workspace database query failed.");
    const result = await response.json();
    if (!Array.isArray(result.rows)) throw Error("Unexpected workspace database response.");
    return result.rows;
  };
}
