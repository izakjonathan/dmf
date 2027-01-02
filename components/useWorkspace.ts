"use client";
import { useCallback, useRef, useState } from "react";
import { noteVersion } from "@/lib/app-version";
import { deskUrl, takeDeskAnswer } from "@/lib/desk-request";
import type { WorkspaceView } from "@/lib/workspace-view";

type Gate = "setup" | "login";
type DeskResponse = ({ mode: "app" } & WorkspaceView) | { mode: Gate };
type Snapshot = WorkspaceView & { checkedAt: number };
const refreshAfterMs = 30_000;
const busyRetryDelayMs = 1_500;

export function useWorkspace(onGate: (gate: Gate) => void) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const latest = useRef<Snapshot | null>(null);
  const etag = useRef<string | null>(null);
  const pending = useRef<Promise<void> | null>(null);
  const generation = useRef(0);
  const session = useRef(0);

  const accept = useCallback((view: WorkspaceView, tag: string | null = null) => {
    if (latest.current && view.workspace.revision < latest.current.workspace.revision) return;
    generation.current++;
    pending.current = null;
    etag.current = tag;
    // Keep only the redacted projection, not mutation messages or copied links.
    const { workspace, bookings, demo, publicTest } = view;
    const database = view.database ?? latest.current?.database;
    const mailQueue = view.mailQueue ?? latest.current?.mailQueue;
    latest.current = { workspace, bookings, demo, publicTest, database, mailQueue, checkedAt: Date.now() };
    setSnapshot(latest.current);
  }, []);

  const clear = useCallback(() => {
    session.current++;
    generation.current++;
    pending.current = null;
    latest.current = null;
    etag.current = null;
    setSnapshot(null);
  }, []);

  const refresh = useCallback((force = false) => {
    if (pending.current) return pending.current;
    if (!force && latest.current && Date.now() - latest.current.checkedAt < refreshAfterMs)
      return Promise.resolve();
    const version = ++generation.current;
    const run = async () => {
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const tag = !force && latest.current ? etag.current : null;
          const response = await takeDeskAnswer() ?? await fetch(deskUrl, {
            cache: "no-store",
            headers: tag ? { "If-None-Match": tag } : undefined,
          });
          noteVersion(response);
          if (response.status === 304 && version === generation.current && latest.current) {
            // Nothing has changed, so nothing is drawn again either.
            latest.current = { ...latest.current, checkedAt: Date.now() };
            return;
          }
          if (version !== generation.current) return;
          const result = await response.json() as DeskResponse & { error?: string; code?: string };
          if (version !== generation.current) return;
          if (!response.ok) {
            // Read only: a briefly busy workspace should not strand the user at the gate.
            // Booking saves, mail sends and all other mutations are never retried here.
            if (attempt === 0 && response.status === 409 && result.code === "WORKSPACE_BUSY") {
              await new Promise<void>((resolve) => setTimeout(resolve, busyRetryDelayMs));
              if (version !== generation.current) return;
              continue;
            }
            throw Error(result.error || "Could not open Stagebook. Try again.");
          }
          if (result.mode === "app") accept(result, response.headers.get("ETag"));
          else if (result.mode === "login" || result.mode === "setup") {
            clear();
            onGate(result.mode);
          } else throw Error("Could not open Stagebook. Try again.");
          return;
        }
      } catch (error) {
        if (version === generation.current) throw error;
      } finally {
        if (version === generation.current) pending.current = null;
      }
    };
    pending.current = run();
    return pending.current;
  }, [accept, clear, onGate]);

  // A mutation begun under a previous session can't restore its data after logout.
  const scope = session.current;
  const acceptMutation = useCallback(
    (view: WorkspaceView) => {
      if (scope === session.current && latest.current) accept(view);
    },
    [accept, scope],
  );
  return { snapshot, accept: acceptMutation, refresh, clear };
}
