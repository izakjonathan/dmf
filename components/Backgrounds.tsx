"use client";

import { useRef, useState, type ChangeEvent } from "react";
import type { Backgrounds as Chosen, BackgroundSlot } from "@/lib/background-choice";
import { readPicture } from "@/lib/picture-file";

const pictures: { slot: BackgroundSlot; label: string }[] = [
  { slot: "light-wide", label: "Light, computer" }, { slot: "light-tall", label: "Light, phone" },
  { slot: "dark-wide", label: "Dark, computer" }, { slot: "dark-tall", label: "Dark, phone" },
];

/** The venue's own pictures behind the pages. `onSave` throws when it fails. */
export function Backgrounds({ chosen, onSave }: { chosen: Chosen; onSave: (slot: BackgroundSlot, image: string | null) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<BackgroundSlot>();
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function save(next: BackgroundSlot, work: string, message: string, image: () => Promise<string | null>) {
    setSlot(next);
    setWorking(work);
    setError("");
    setDone("");
    try {
      await onSave(next, await image());
      setDone(message);
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setWorking("");
    }
  }
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file && slot) void save(slot, "Uploading…", "Background saved.", () => readPicture(file, { longest: 2880, quality: 0.94, keep: true }));
  }

  return <div className="backgrounds">
    {error && <p className="error" role="alert">{error}</p>}
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a background" hidden onChange={choose} />
    <ul>
      {pictures.map(({ slot: own, label }) => {
        const name = chosen[own], busy = slot === own && working;
        return <li key={own} data-slot={own} aria-busy={Boolean(busy)}>
          <i aria-hidden="true"><b style={name ? { background: `url("/api/band-picture/${name}") center / cover` } : { background: `url("/backgrounds/${own}.webp") 0 0 / 100% 100%` }} /></i>
          <span>{label}</span>
          <div>
            <button type="button" className="desk-soft" disabled={Boolean(working)} aria-label={`${name ? "Replace" : "Upload"}: ${label}`}
              onClick={() => { setSlot(own); input.current?.click(); }}>{busy || (name ? "Replace" : "Upload")}</button>
            {name && !busy && <button type="button" className="desk-soft" disabled={Boolean(working)} aria-label={`Remove: ${label}`}
              onClick={() => { if (confirm("Remove this picture? Stagebook’s own background shows again.")) void save(own, "Removing…", "Background removed.", async () => null); }}>Remove</button>}
          </div>
        </li>;
      })}
    </ul>
    <p role="status" className="sr-only">{done}</p>
  </div>;
}
