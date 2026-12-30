"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const time = 320;

/** Opens and folds away what belongs to a row, so the rows below glide instead of jumping. It can turn around halfway. */
export function RowFold({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  // While it folds away it keeps showing what it showed last.
  const last = useRef(children);
  if (open) last.current = children;
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  const moving = useRef<Animation>(undefined);
  useLayoutEffect(() => {
    const fold = ref.current;
    if (!fold || was.current === open) return;
    was.current = open;
    const from = moving.current ? fold.getBoundingClientRect().height : open ? 0 : fold.offsetHeight;
    const seen = moving.current ? getComputedStyle(fold).opacity : open ? "0" : "1";
    moving.current?.cancel();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !fold.animate) { if (!open) setShown(false); return; }
    const animation = moving.current = fold.animate(
      [{ height: `${from}px`, opacity: seen, overflow: "clip" }, { height: open ? `${fold.offsetHeight}px` : "0px", opacity: open ? 1 : 0, overflow: "clip" }],
      { duration: time, easing: "cubic-bezier(0.4, 0, 0.1, 1)", fill: open ? "none" : "forwards" });
    animation.onfinish = () => { moving.current = undefined; if (!open) setShown(false); };
  }, [open]);
  return shown && <div ref={ref} className="row-fold" inert={!open}>{last.current}</div>;
}

/** Keeps a pressed row where it is on the screen while an open row above it folds away. Scrolling yourself ends it. */
export function holdRow(row: HTMLElement) {
  const top = row.getBoundingClientRect().top, end = performance.now() + time + 100;
  let held = true;
  const release = () => { held = false; };
  const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  for (const name of events) addEventListener(name, release, { passive: true, once: true });
  const step = () => {
    if (!held || !row.isConnected || performance.now() > end) {
      for (const name of events) removeEventListener(name, release);
      return;
    }
    const moved = row.getBoundingClientRect().top - top;
    if (Math.abs(moved) >= 1) scrollBy({ top: moved, behavior: "instant" });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
