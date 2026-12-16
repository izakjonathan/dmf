"use client";

import { useSyncExternalStore } from "react";

// Which control center layout to show, remembered per device: the calm layout (default) or the classic one.
export type ControlLayout = "calm" | "classic";
export const layoutKey = "stagebook-layout";
const changed = "stagebook-layout-change";

function read(): ControlLayout {
  try {
    return localStorage.getItem(layoutKey) === "classic" ? "classic" : "calm";
  } catch {
    return "calm";
  }
}

function subscribe(callback: () => void) {
  window.addEventListener(changed, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(changed, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useControlLayout(): ControlLayout {
  return useSyncExternalStore(subscribe, read, () => "calm");
}

export function setControlLayout(layout: ControlLayout) {
  try { localStorage.setItem(layoutKey, layout); } catch { /* storage unavailable: applies for this visit only */ }
  window.dispatchEvent(new Event(changed));
}

/** One button that switches to the other layout. */
export function LayoutSwitch({ className = "workspace-nav-button" }: { className?: string }) {
  const layout = useControlLayout();
  const other: ControlLayout = layout === "calm" ? "classic" : "calm";
  return (
    <button type="button" className={className} onClick={() => setControlLayout(other)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
      <span>{layout === "calm" ? "Switch to classic layout" : "Switch to the new layout"}</span>
    </button>
  );
}
