"use client";

import { useLayoutEffect, useRef } from "react";
import { money } from "@/lib/model";

/** Counts from 0 to the total when it appears, and from the old total to the new one when it changes. */
function CalmCount({ value, format, step = 1 }: { value: number; format: (value: number) => string; step?: number }) {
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
    // Only the digits change and nothing moves, so it also counts with Reduce Motion on.
    if (start === value) {
      write(value);
      return;
    }
    write(start);
    // A new page slides in first. The amount waits at 0 until it can be read, and only then starts counting.
    const wait = start === 0 ? 320 : 0;
    let began = 0, frame = 0;
    const tick = (now: number) => {
      began ||= now;
      const progress = Math.min(1, Math.max(0, now - began - wait) / 1000);
      write(progress === 1 ? value : Math.round((start + (value - start) * (1 - (1 - progress) ** 2)) / step) * step);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, format, step]);

  return <span className="calm-count">
    <span className="sr-only">{total}</span>
    <span className="calm-count-size" aria-hidden="true">{total}</span>
    <span ref={output} aria-hidden="true">{total}</span>
  </span>;
}

const whole = (value: number) => value.toLocaleString("da-DK");

/** A number that is not money, counted up the same way. */
export function Count({ value }: { value: number }) {
  return <CalmCount value={value} format={whole} />;
}

const kr = (minor: number) => money(minor).replace(/\s*kr\.$/u, "");

/** A large amount: it counts up in whole kroner, and "kr." is small beside it. */
export function Amount({ value }: { value: number }) {
  return <><CalmCount value={value} format={kr} step={100} /><i> kr.</i></>;
}
