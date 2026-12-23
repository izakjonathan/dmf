"use client";

import { useLayoutEffect, useRef } from "react";
import { money } from "@/lib/model";

const motionPreference = "(prefers-reduced-motion: reduce)";

/** Count toward the total with a bounded number of text updates and a stable width. */
function CalmCount({ value, format }: { value: number; format: (value: number) => string }) {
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

const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");

/** A large amount: it counts up, and "kr." is small beside it. */
export function Amount({ value }: { value: number }) {
  return <><CalmCount value={value} format={kr} /><i> kr.</i></>;
}
