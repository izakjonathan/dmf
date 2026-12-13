"use client";

import { useState } from "react";
import type { WorkspaceView } from "@/lib/workspace-view";

export function EmailDelivery({ status, accept }: {
  status: NonNullable<WorkspaceView["mailQueue"]>;
  accept: (snapshot: WorkspaceView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const { ready, deferred, review } = status;
  if (!ready && !deferred && !review && !feedback) return null;

  async function sendQueued() {
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await fetch("/api/workspace-mail/drain", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "The email queue could not be processed.");
      accept(result);
      setFeedback({ text: result.delivery.sent
        ? `${result.delivery.sent} ${result.delivery.sent === 1 ? "email" : "emails"} sent.`
        : "No email was sent in this pass." });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "The email queue could not be processed.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return <section className="desk-portal-card" aria-label="Email delivery">
    <header>
      <div>
        <h2>Email delivery</h2>
        <p>{[
          ready ? `${ready} queued` : "",
          deferred ? `${deferred} retry scheduled` : "",
          review ? `${review} to review` : "",
        ].filter(Boolean).join(" · ") || "Queue clear"}</p>
      </div>
      {ready + deferred > 0 && <button type="button" className="action-quiet" disabled={busy}
        onClick={() => void sendQueued()}>{busy ? "Sending…" : "Send queued email"}</button>}
    </header>
    {review > 0 && <p className="desk-empty">Open Email status on the affected booking or review signing requests in Contracts.</p>}
    {feedback && <p className={feedback.error ? "error" : "desk-empty"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </section>;
}
