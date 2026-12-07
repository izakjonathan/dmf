"use client";

import { useEffect, useState } from "react";
import { modeKey } from "@/lib/color-mode";
import { paletteChanged } from "./ThemeRuntime";

export function ColorModeButton() {
  const [dark, setDark] = useState<boolean>();
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDark(document.documentElement.dataset.colorMode
      ? document.documentElement.dataset.colorMode === "dark"
      : media.matches);
    update();
    media.addEventListener("change", update);
    window.addEventListener("stagebook-color-mode", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("stagebook-color-mode", update);
    };
  }, []);

  return <button type="button" className="color-mode-switch" aria-label="Dark mode"
    aria-pressed={dark ?? false} disabled={dark === undefined} onClick={() => {
      if (dark === undefined) return;
      const mode = dark ? "light" : "dark";
      document.documentElement.dataset.colorMode = mode;
      try { localStorage.setItem(modeKey, mode); } catch {}
      window.dispatchEvent(new Event("stagebook-color-mode"));
      paletteChanged();
    }}><span aria-hidden="true" />Dark mode</button>;
}
