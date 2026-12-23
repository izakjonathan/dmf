"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { attachGlass } from "./refraction";
import "./glass.css";

type GlassOptions = {
  /** The decorative element behind the glass. Leave it out for plain frosted glass. */
  backdrop?: RefObject<HTMLElement | SVGSVGElement | null>;
  /** How far in from the edge the bend reaches, in pixels. */
  bezel?: number;
};

function useGlass<T extends HTMLElement>({ backdrop, bezel }: GlassOptions, defaultBezel: number) {
  const glass = useRef<T>(null);
  const defs = useRef<SVGSVGElement>(null);
  const view = useRef<HTMLSpanElement>(null);
  const depth = bezel ?? defaultBezel;

  useEffect(() => {
    if (!glass.current || !defs.current || !view.current || !backdrop?.current) return;
    return attachGlass({ glass: glass.current, defs: defs.current, view: view.current, backdrop: backdrop.current, bezel: depth });
  }, [backdrop, depth]);

  const lens = (
    <span className="glass-lens" aria-hidden="true" inert>
      <svg ref={defs} width="0" height="0" style={{ position: "absolute" }} />
      <span className="glass-soft"><span className="glass-view" ref={view} /></span>
    </span>
  );
  return [glass, lens] as const;
}

const join = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");

export function GlassCard({ backdrop, bezel, className, children, ...rest }: GlassOptions & ComponentPropsWithoutRef<"section">) {
  const [ref, lens] = useGlass<HTMLElement>({ backdrop, bezel }, 28);
  return <section {...rest} ref={ref} className={join("glass glass-card", className)}>{lens}{children}</section>;
}

export function GlassButton({ backdrop, bezel, className, children, type = "button", ...rest }: GlassOptions & ComponentPropsWithoutRef<"button">) {
  const [ref, lens] = useGlass<HTMLButtonElement>({ backdrop, bezel }, 20);
  return <button {...rest} type={type} ref={ref} className={join("glass glass-button", className)}>{lens}{children}</button>;
}

export type GlassDockItem<Id extends string> = { id: Id; label: string; icon: ReactNode };
type GlassDockProps<Id extends string> = GlassOptions &
  Omit<ComponentPropsWithoutRef<"nav">, "onChange" | "children"> & {
    items: readonly GlassDockItem<Id>[];
    value: Id;
    onChange: (id: Id) => void;
    "aria-label": string;
  };

export function GlassDock<Id extends string>({ backdrop, bezel, className, items, value, onChange, style, ...rest }: GlassDockProps<Id>) {
  const [ref, lens] = useGlass<HTMLElement>({ backdrop, bezel }, 24);
  const at = items.findIndex((item) => item.id === value);
  return (
    <nav {...rest} ref={ref} className={join("glass glass-dock", className)}
      style={{ ...style, "--glass-dock-count": items.length, "--glass-dock-at": at } as CSSProperties}>
      {lens}
      {at >= 0 && <span className="glass-dock-marker" aria-hidden="true" />}
      {items.map((item) => (
        <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}>
          {item.icon}
          {item.label}
        </button>
      ))}
    </nav>
  );
}
