"use client";

import { useSyncExternalStore } from "react";

// Matches the 820px breakpoint in control.css. A phone turned on its side is wide but low, and keeps the phone's pages.
const query = "(min-width: 821px) and (min-height: 480px)";
const subscribe = (changed: () => void) => {
  const media = matchMedia(query);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};

/** Whether this is a computer or a tablet on its side, rather than a phone. */
export const useWide = () => useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => false);
