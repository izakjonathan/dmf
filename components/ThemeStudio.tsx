"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import {
  changedContrastWarnings,
  colorFor,
  criticalContrastWarnings,
  cssColor,
  publishSchema,
  themeColors,
  themeGroups,
  type ColorMode,
  type Palette,
  type ThemeColor,
  type ThemeSnapshot,
} from "@/lib/theme";
import { applyPublishedPalette, paletteChanged } from "./ThemeRuntime";

type LivePalette = ThemeSnapshot & { enabled: boolean };
const colorPattern = /^#[0-9a-f]{6}$/i;

export function ThemeStudio({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [live, setLive] = useState<LivePalette>();
  const [draft, setDraft] = useState<Palette>({});
  const [hexText, setHexText] = useState<Palette>({});
  const [previewMode, setPreviewMode] = useState<ColorMode>(() => typeof document !== "undefined" && (document.documentElement.dataset.colorMode ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark" ? "dark" : "light");
  const [preview, setPreview] = useState<"venue" | "public">("venue");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"load" | "publish" | null>("load");
  const [conflict, setConflict] = useState(false);
  const dirty = Boolean(live && themeColors.some(([key]) => live.palette[key] !== draft[key]));
  const invalid = Object.values(hexText).some((value) => !colorPattern.test(value));
  const warnings = changedContrastWarnings(draft);
  const blocked = criticalContrastWarnings(draft);

  async function load(signal?: AbortSignal) {
    setBusy("load");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/theme", { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load colors.");
      const next = publishSchema.parse({ palette: result.palette, revision: result.revision });
      setLive({ ...next, enabled: result.enabled === true });
      setDraft(next.palette);
      setHexText({});
      setConflict(false);
    } catch (e) {
      if (!signal?.aborted) setError((e as Error).message);
    } finally {
      if (!signal?.aborted) setBusy(null);
    }
  }

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!live || !dirty) return;
    const root = document.documentElement;
    root.setAttribute("data-theme-preview", "");
    for (const [key] of themeColors) root.style.setProperty(cssColor(key), draft[key] ?? "initial");
    paletteChanged();
    return () => {
      for (const [key] of themeColors) root.style.removeProperty(cssColor(key));
      root.removeAttribute("data-theme-preview");
      paletteChanged();
    };
  }, [live, draft, dirty]);

  function change(key: ThemeColor, value: string) {
    setNotice("");
    setHexText((current) => ({ ...current, [key]: value }));
    if (colorPattern.test(value))
      setDraft((current) => ({ ...current, [key]: value.toLowerCase() }));
  }
  function restore(key: ThemeColor) {
    setNotice("");
    setHexText(({ [key]: _, ...rest }) => rest);
    setDraft(({ [key]: _, ...rest }) => rest);
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!live?.enabled || !dirty || busy || invalid || conflict || blocked.length) return;
    setBusy("publish");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ palette: draft, revision: live.revision }),
      });
      const result = await response.json();
      if (!response.ok) {
        setConflict(response.status === 409);
        throw new Error(result.error || "Could not publish colors.");
      }
      const next = publishSchema.parse({ palette: result.palette, revision: result.revision });
      applyPublishedPalette(next.palette);
      setLive({ ...next, enabled: true });
      setDraft(next.palette);
      setHexText({});
      setNotice("Published site-wide.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const previewStyle = Object.fromEntries(
    themeColors.map(([key]) => [`--preview-${key}`, colorFor(draft, key, previewMode)]),
  ) as CSSProperties;
  return (
    <dialog
      className="dialog studio-dialog"
      ref={dialog}
      aria-labelledby="studio-title"
      onCancel={(event) => {
        event.preventDefault();
        if (busy !== "publish") onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && busy !== "publish") onClose();
      }}
    >
      <form className="studio-form" onSubmit={publish}>
        <header className="studio-heading">
          <div>
            <h2 id="studio-title">UI Studio</h2>
            <p>Preview here. Publish for everyone.</p>
          </div>
          <button autoFocus type="button" className="action-icon" aria-label="Close UI Studio"
            onClick={onClose} disabled={busy === "publish"}>×</button>
        </header>
        {busy === "load" && <p role="status">Loading colors…</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="banner" role="status">{notice}</p>}
        {(!live || conflict) && !busy && (
          <button type="button" className="secondary" onClick={() => void load()}>
            {conflict ? "Load latest colors" : "Try again"}
          </button>
        )}
        {live && <>
          {!live.enabled && <p className="fine">This environment supports previews only.</p>}
          <div className="studio-view-switch" aria-label="Preview surface" role="group">
            <button type="button" className="action-quiet" aria-pressed={preview === "venue"} onClick={() => setPreview("venue")}>Venue</button>
            <button type="button" className="action-quiet" aria-pressed={preview === "public"} onClick={() => setPreview("public")}>Guest links</button>
            <label className="studio-mode">Preview mode <select value={previewMode} onChange={(event) => setPreviewMode(event.target.value === "dark" ? "dark" : "light")}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select></label>
          </div>
          <div className="studio-sample" style={previewStyle} aria-hidden="true">
            <div className="studio-sample-chrome" />
            <strong>{preview === "venue" ? "Performance overview" : "Artist registration"}</strong>
            <div className="studio-sample-main">
              <p>{preview === "venue" ? "Friday, 21:00 · 2 sets" : "Your details"}</p>
              <span className="studio-sample-button">{preview === "venue" ? "Confirm performance" : "Continue"}</span>
            </div>
          </div>
          {blocked.length > 0 && <p className="fine">
            Increase contrast to publish: {blocked.join(", ")}.
          </p>}
          {warnings.length > 0 && (
            <details className="studio-contrast">
              <summary>Contrast warning ({warnings.length})</summary>
              <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
            </details>
          )}
          {themeGroups.map(({ title, colors }, index) => (
            <details className="studio-group" key={title} open={index === 0 || undefined}>
              <summary>{title}</summary>
              <fieldset disabled={busy !== null}>
                <legend className="sr-only">{title}</legend>
                {colors.map(([key, label]) => {
                  const value = hexText[key] ?? colorFor(draft, key, previewMode);
                  return (
                    <div className="studio-color" key={key}>
                      <label htmlFor={`studio-${key}`}>{label}</label>
                      <input id={`studio-${key}`} type="color" value={colorFor(draft, key, previewMode)}
                        onChange={(event) => change(key, event.target.value)} />
                      <input className="studio-hex" type="text" maxLength={7} spellCheck={false} autoComplete="off"
                        aria-label={`${label} hex`} aria-invalid={!colorPattern.test(value) || undefined}
                        value={value}
                        onChange={(event) => change(key, event.target.value.trim())} />
                      <button type="button" className="action-quiet" disabled={!draft[key] && hexText[key] === undefined}
                        aria-label={`Use default for ${label}`} onClick={() => restore(key)}>Default</button>
                    </div>
                  );
                })}
              </fieldset>
            </details>
          ))}
          <footer className="studio-actions">
            <button type="button" className="action-quiet" disabled={busy !== null || !Object.keys(draft).length && !invalid}
              onClick={() => { setDraft({}); setHexText({}); setNotice(""); }}>Restore defaults</button>
            <button type="submit" className="action-primary" disabled={!live.enabled || !dirty || invalid || busy !== null || conflict || blocked.length > 0}>
              {busy === "publish" ? "Publishing…" : "Publish site colors"}
            </button>
          </footer>
        </>}
      </form>
    </dialog>
  );
}
