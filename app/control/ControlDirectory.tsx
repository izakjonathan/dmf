"use client";

import { useEffect, useState } from "react";
import ArtistDirectory from "./ArtistDirectory";
import { DirectoryFrame } from "./DirectoryFrame";
import { controlPermissions, type Directory, type DirectoryChange, type VenueMembership } from "./directory-model";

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
    <DirectoryFrame title="Artist directory" intro="Musicians and bands saved for this venue.">
      {directoryError && <p role="alert" className="error directory-error">
        {directoryError} <button type="button" className="desk-soft" onClick={() => void refreshDirectory()}>Retry</button>
      </p>}
      {directory ? <ArtistDirectory directory={directory} venue={activeVenue} editable={controlPermissions(activeVenue.role).editDirectory} onSave={saveDirectory} query={query} onQuery={setQuery} />
        : !directoryError && <p role="status" className="run-none desk-card">Loading artist directory…</p>}
    </DirectoryFrame>
  );
}
