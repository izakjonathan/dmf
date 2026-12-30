"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Follows one screen width. On the server, and until the page is ready, it is false. */
function useMedia(query: string) {
  const watch = useCallback((changed: () => void) => {
    const media = matchMedia(query);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, [query]);
  return useSyncExternalStore(watch, () => matchMedia(query).matches, () => false);
}

/**
 * Whether this is a computer or a tablet on its side, rather than a phone. Matches the 820px breakpoint in control.css.
 * A phone turned on its side is wide but low, and keeps the phone's pages.
 */
export const useWide = () => useMedia("(min-width: 821px) and (min-height: 480px)");

/** Whether a list and what is chosen in it fit beside each other. Matches the 1100px breakpoint in control.css. */
export const useBeside = () => useMedia("(min-width: 1101px)");

/** Wide enough to keep the selected booking open beside the list. Smaller screens open it in a window instead. */
export const useBookingPanel = () => useMedia("(min-width: 1180px)");
