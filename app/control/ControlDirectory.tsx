"use client";

import { useEffect, useState } from "react";
import { SchemeSwitch } from "@/components/SchemeSwitch";
import { controlNavigation, controlNavigationIcons } from "@/components/control-navigation";
import { controlWorkspaceHref, workspacePath } from "@/lib/workspace-location";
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
        <div className={styles.venueCard}>
          <strong>{activeVenue.name}</strong>
          <small>{activeVenue.role === "admin" ? "Administrator" : activeVenue.role === "booker" ? "Booker" : "Finance"}</small>
        </div>
        <nav aria-label="Control Center">
          <a className={styles.directoryBack} href="/control"><WorkspaceIcon name="overview" /> Back to Control Center</a>
          {controlNavigation.map((group) => <div key={group.label} className={styles.directoryNavGroup}>
            <p>{group.label}</p>
            {group.pages.map((item) => <a href={controlWorkspaceHref(workspacePath(item))} key={item}>
              <WorkspaceIcon name={controlNavigationIcons[item]} />{item === "Overview" ? "Today" : item}
            </a>)}
          </div>)}
          <a href="/control?directory=1" aria-current="page"><WorkspaceIcon name="people" /> Artist directory</a>
        </nav>
        <footer className={styles.sidebarFooter}>
          <SchemeSwitch />
          <form action={signOutWorkbook}><button><WorkspaceIcon name="logout" /> Sign out</button></form>
        </footer>
      </aside>
      <main className={styles.main}>
        <header className={styles.pagehead}>
          <h1>Artist directory</h1>
          <p>Musicians and bands saved for this venue.</p>
        </header>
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
