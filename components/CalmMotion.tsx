"use client";

import { useLayoutEffect, useRef } from "react";
import { money } from "@/lib/model";

const motionPreference = "(prefers-reduced-motion: reduce)";

/** Counts from 0 to the total when it appears, and from the old total to the new one when it changes. */
function CalmCount({ value, format }: { value: number; format: (value: number) => string }) {
  const output = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const total = format(value);

  useLayoutEffect(() => {
    const element = output.current;
    if (!element) return;
    const start = shown.current;
    const write = (amount: number) => {
      shown.current = amount;
      element.textContent = format(amount);
    };
    if (start === value || window.matchMedia(motionPreference).matches) {
      write(value);
      return;
    }
    write(start);
    // The clock starts at the first painted frame, so a busy page never skips the beginning.
    let began = 0, frame = 0;
    const tick = (now: number) => {
      began ||= now;
      const progress = Math.min(1, (now - began) / 800);
      write(progress === 1 ? value : Math.round(start + (value - start) * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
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

const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");

/** A large amount: it counts up, and "kr." is small beside it. */
export function Amount({ value }: { value: number }) {
  return <><CalmCount value={value} format={kr} /><i> kr.</i></>;
}
