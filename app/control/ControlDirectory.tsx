"use client";

import { useEffect, useState } from "react";
import { WorkspaceIcon } from "@/components/WorkspaceChrome";
import ArtistDirectory from "./ArtistDirectory";
import { signOutWorkbook } from "./workbook-actions";
import { controlPermissions, type Directory, type DirectoryChange, type VenueMembership } from "./directory-model";
import styles from "./control.module.css";

export default function ControlDirectory({ activeVenue }: { activeVenue: VenueMembership }) {
  const directoryUrl = "/control/directory?venue=" + encodeURIComponent(activeVenue.id);
  const [directory, setDirectory] = useState<Directory | null>(null);
  const [directoryError, setDirectoryError] = useState("");
  const [query, setQuery] = useState("");

  async function refreshDirectory(signal?: AbortSignal) {
    try {
      const response = await fetch(directoryUrl, { cache: "no-store", signal });
      if (response.status === 401) {
        window.location.replace("/control");
        return;
      }
      if (response.status === 403) {
        setDirectory(null);
        throw Error();
      }
      if (!response.ok) throw Error();
      const records: Directory = await response.json();
      if (!signal?.aborted) {
        setDirectory(records);
        setDirectoryError("");
      }
    } catch {
      if (!signal?.aborted)
        setDirectoryError("Could not load the artist directory.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refreshDirectory(controller.signal);
    return () => controller.abort();
  }, [directoryUrl]);

  async function saveDirectory(change: DirectoryChange) {
    const response = await fetch(directoryUrl, {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change),
    });
    if (response.status === 401) {
      window.location.replace("/control");
      throw Error("Sign in again to continue.");
    }
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Error(result.error || "Could not save the directory record.");
    }
    await refreshDirectory();
  }

  return (
    <div className={styles.shell} data-control-workspace="">
      <aside className={styles.sidebar}>
        <div className={styles.identity}>
          <strong className={styles.wordmark}>stagebook<span>.</span></strong>
          <span>Control Center</span>
        </div>
        <footer className={styles.sidebarFooter}>
          <strong>{activeVenue.name}</strong>
          <div>
            <a href="/control">Back to Control Center <WorkspaceIcon name="arrow" /></a>
            <form action={signOutWorkbook}><button>Sign out</button></form>
          </div>
        </footer>
      </aside>
      <main className={styles.main}>
        <h1>Artist directory</h1>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <WorkspaceIcon name="search" />
            <input aria-label="Search artists" placeholder="Search musicians or bands" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
        {directoryError && <p role="alert" className={styles.notice}>
          {directoryError} <button onClick={() => void refreshDirectory()}>Retry</button>
        </p>}
        {directory ? <ArtistDirectory directory={directory} editable={controlPermissions(activeVenue.role).editDirectory} onSave={saveDirectory} query={query} />
          : !directoryError && <p role="status" className={styles.empty}>Loading artist directory…</p>}
      </main>
    </div>
  );
}
