"use client";

import { useLayoutEffect, useRef } from "react";

const motionPreference = "(prefers-reduced-motion: reduce)";

/** Follow the lead card through the layout change without capturing the grid. */
export function useLeadCardMotion<T extends HTMLElement>(layout: "stack" | "grid") {
  const card = useRef<T>(null);
  const origin = useRef<DOMRect>(null);

  function rememberPosition() {
    origin.current = window.matchMedia(motionPreference).matches
      ? null
      : card.current?.getBoundingClientRect() ?? null;
  }

  useLayoutEffect(() => {
    const element = card.current;
    const from = origin.current;
    origin.current = null;
    if (!element?.animate || !from?.width || window.matchMedia(motionPreference).matches) return;
    const to = element.getBoundingClientRect();
    if (!to.width || to.bottom <= 0 || to.top >= window.innerHeight) return;
    const x = from.left - to.left;
    const y = from.top - to.top;
    const scale = Math.max(0.9, Math.min(1.1, from.width / to.width));
    if (Math.abs(x) < 1 && Math.abs(y) < 1 && Math.abs(1 - scale) < 0.01) return;

    for (const animation of element.getAnimations()) {
      if ("animationName" in animation && animation.animationName === "calm-cue-in") animation.cancel();
    }
    const animation = element.animate([
      { transformOrigin: "top left", transform: `translate(${x}px, ${y}px) scale(${scale})` },
      { transformOrigin: "top left", transform: "none" },
    ], { duration: 180, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
    return () => animation.cancel();
  }, [layout]);

  return { card, rememberPosition };
}

/** Count toward the total with a bounded number of text updates and a stable width. */
export function CalmCount({ value, format }: { value: number; format: (value: number) => string }) {
  const output = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const total = format(value);

  useLayoutEffect(() => {
    const element = output.current;
    if (!element) return;
    const preference = window.matchMedia(motionPreference);
    const start = shown.current;
    const write = (amount: number) => {
      shown.current = amount;
      element.textContent = format(amount);
    };
    if (start === value || preference.matches) {
      write(value);
      return;
    }

    write(start);
    const began = performance.now();
    const steps = 8;
    let lastStep = 0;
    let frame = 0;
    const tick = (now: number) => {
      const step = Math.min(steps, Math.floor((now - began) * steps / 360));
      if (preference.matches) {
        write(value);
        return;
      }
      if (step > lastStep) {
        lastStep = step;
        const progress = 1 - (1 - step / steps) ** 3;
        write(Math.round(start + (value - start) * progress));
      }
      if (step < steps) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, format]);

  return <span className="calm-count">
    <span className="sr-only">{total}</span>
    <span className="calm-count-size" aria-hidden="true">{total}</span>
    <span ref={output} aria-hidden="true">{total}</span>
  </span>;
}
