"use client";

import { useEffect, useSyncExternalStore } from "react";
import { glassKey, readGlass, type GlassChoice } from "@/lib/glass-choice";
import { ChoiceSwitch } from "./ChoiceSwitch";

// <html data-glass> is the one place that holds the choice. The styles are at the end of app/taste.css.
function watch(changed: () => void) {
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-glass", "data-scheme"] });
  return () => observer.disconnect();
}
/** The chosen glass. Pages for bands and musicians never set it, so they keep the standard one. */
export const useGlassChoice = () => useSyncExternalStore(watch, () => readGlass(document.documentElement.dataset.glass), () => "standard" as const);
export const useDarkScheme = () => useSyncExternalStore(watch, () => document.documentElement.dataset.scheme === "dark", () => true);

function apply(glass: GlassChoice) {
  if (glass === "standard") delete document.documentElement.dataset.glass;
  else document.documentElement.dataset.glass = glass;
}

/** Applies the saved choice, and clears it when leaving Stagebook. */
export function GlassRuntime() {
  useEffect(() => {
    try { apply(readGlass(localStorage.getItem(glassKey))); } catch { /* Keeps the standard glass. */ }
    return () => apply("standard");
  }, []);
  return null;
}

const sign = (inside: React.ReactNode) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"
  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" />{inside}</svg>;
const options: { value: GlassChoice; label: string; sign: React.ReactNode }[] = [
  { value: "standard", label: "Standard", sign: sign(null) },
  { value: "smoke", label: "Smoke", sign: sign(<path d="M7.5 9.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0M7.5 14.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0" />) },
  { value: "fade", label: "Fade", sign: sign(<path d="M8 17h8M9 13.5h6M10.5 10h3" />) },
  { value: "natural", label: "Natural", sign: sign(<path d="M8 16c0-5 3-8 8-8 0 5-3 8-8 8Zm0 0 4-4" />) },
  { value: "liquid", label: "Liquid", sign: sign(<path d="M12 7.5c2 2.4 3.2 4 3.2 5.7a3.2 3.2 0 0 1-6.4 0c0-1.7 1.2-3.3 3.2-5.7Z" />) },
];

/** The row in More that changes the glass. */
export function GlassRow() {
  const glass = useGlassChoice();
  return <div className="glass-row">
    <span>Glass</span><b aria-hidden="true">{options.find((option) => option.value === glass)?.label}</b>
    <ChoiceSwitch label="Glass" options={options} value={glass} onChange={(next) => {
      try { localStorage.setItem(glassKey, next); } catch { /* Applies for this visit. */ }
      apply(next);
    }} />
  </div>;
}
