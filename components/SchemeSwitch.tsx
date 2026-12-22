"use client";

import { useEffect, useId, useState } from "react";

// Light or dark for the control center, remembered per device. "system" follows the phone or computer.
export type Scheme = "light" | "dark" | "system";
export const schemeKey = "stagebook-scheme";
const schemeChange = "stagebook-scheme-change";

// Runs before the page paints (see app/control/layout.tsx), so a light page never flashes dark.
const scriptFor = (fallback: Scheme) => `try{var s=localStorage.getItem("${schemeKey}")||"${fallback}";if(s==="system")s=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.scheme=s}catch(e){document.documentElement.dataset.scheme="dark"}`;
export const schemeScript = scriptFor("dark");
export const guestSchemeScript = scriptFor("system");

function readScheme(fallback: Scheme = "dark"): Scheme {
  try {
    const value = localStorage.getItem(schemeKey);
    return value === "light" || value === "dark" || value === "system" ? value : fallback;
  } catch {
    return fallback;
  }
}

function apply(scheme: Scheme) {
  const light = scheme === "light" || (scheme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.dataset.scheme = light ? "light" : "dark";
}

// Keeps the page in step with the saved choice and with the system setting, and clears it when leaving /control.
export function SchemeRuntime({ fallback = "dark" }: { fallback?: Scheme }) {
  useEffect(() => {
    apply(readScheme(fallback));
    const media = matchMedia("(prefers-color-scheme: light)");
    const follow = () => { if (readScheme(fallback) === "system") apply("system"); };
    media.addEventListener("change", follow);
    return () => {
      media.removeEventListener("change", follow);
      delete document.documentElement.dataset.scheme;
    };
  }, [fallback]);
  return null;
}

const options: { value: Scheme; label: string; icon: React.ReactNode }[] = [
  { value: "light", label: "Light", icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> },
  { value: "dark", label: "Dark", icon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /> },
  { value: "system", label: "Match device", icon: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></> },
];

export function SchemeSwitch() {
  const [scheme, setScheme] = useState<Scheme>("dark");
  const name = useId();
  useEffect(() => {
    setScheme(readScheme());
    const sync = (event: Event) => setScheme((event as CustomEvent<Scheme>).detail);
    window.addEventListener(schemeChange, sync);
    return () => window.removeEventListener(schemeChange, sync);
  }, []);
  return (
    <div className="scheme-switch" role="radiogroup" aria-label="Appearance">
      {options.map((option) => (
        <label key={option.value} title={option.label}>
          <input className="sr-only" type="radio" name={name} value={option.value} checked={scheme === option.value}
            onChange={() => {
              try { localStorage.setItem(schemeKey, option.value); } catch { /* Applies for this visit. */ }
              apply(option.value);
              window.dispatchEvent(new CustomEvent<Scheme>(schemeChange, { detail: option.value }));
            }} />
          <span className="sr-only">{option.label}</span>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{option.icon}</svg>
        </label>
      ))}
    </div>
  );
}
