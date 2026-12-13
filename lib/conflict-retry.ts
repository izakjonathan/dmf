// Saves are compare-and-swap on the workspace revision, so two people saving at once
// cannot overwrite each other. The loser gets WORKSPACE_CONFLICT. Every mutating route
// reads the state, validates against it and writes it back, with no side effects before
// the write, so the whole handler can safely run again on fresh state.
export async function withConflictRetry(
  req: Request,
  handler: (req: Request) => Promise<Response>,
  { attempts = 4, budgetMs = 25_000 }: { attempts?: number; budgetMs?: number } = {},
) {
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    const response = await handler(req.clone());
    if (response.status !== 409 || attempt >= attempts || Date.now() - started > budgetMs) return response;
    const body = await response.clone().json().catch(() => null) as { code?: string } | null;
    if (body?.code !== "WORKSPACE_CONFLICT") return response;
    await new Promise(resolve => setTimeout(resolve, 120 * attempt + Math.random() * 280));
  }
}
