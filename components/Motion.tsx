"use client";

/// <reference types="react/canary" />
import { addTransitionType, startTransition, useEffect, useRef, useState } from "react";

/** True when the person has asked their system for less motion. */
export function reducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Runs a state change as a view transition tagged with `type`, so the matching
 * <ViewTransition> boundaries animate it. Without a type, or with reduced motion,
 * the change still happens; it just isn't tagged, and the boundaries stay still.
 */
export function animate(type: string | null, update: () => void) {
  startTransition(() => {
    if (type && !reducedMotion()) addTransitionType(type);
    update();
  });
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

/** A number that counts from where it was to where it is, once, when it appears or changes. */
export function CountUp({ value, format, duration = 700 }: { value: number; format: (value: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || reducedMotion()) { setShown(value); return; }
    let frame = 0;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / duration);
      setShown(Math.round(start + (value - start) * easeOut(t)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return <><span className="sr-only">{format(value)}</span><span aria-hidden="true">{format(shown)}</span></>;
}
