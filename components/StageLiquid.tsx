"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useDarkScheme } from "./GlassSwitch";
import { GlassCard } from "./liquid-glass/glass-card";
import { watchInk } from "./StageGlass";

// The colours of the glass: --calm-surface in dark and in light, and --calm-text for dark glass in light (app/control.css).
const night = "#171b27", paper = "#ffffff", ink = "#10131b";

/**
 * A panel or label on a band's picture, in the liquid glass of components/liquid-glass (WebGL). Loaded only when Liquid is chosen in More.
 * The tint is measured like the standard glass (lib/glass-ink.ts), so the text stays readable.
 */
export default function StageLiquid({ className, children }: { className: string; children: ReactNode }) {
  const place = useRef<HTMLSpanElement>(null);
  const measure = useRef<() => void>(undefined);
  const dark = useDarkScheme();
  const [look, setLook] = useState({ tint: 0.56, radius: 14, onDark: false });
  useLayoutEffect(() => {
    const glass = place.current?.parentElement;
    if (!glass) return;
    const watching = watchInk(glass, () => setLook({
      tint: parseFloat(glass.style.getPropertyValue(dark ? "--tint-dark" : "--tint-light")) / 100 || (dark ? 0.56 : 0.2),
      radius: Math.min(parseFloat(getComputedStyle(glass).borderTopLeftRadius) || 0, glass.offsetHeight / 2),
      onDark: !dark && glass.dataset.lightText === "dark",
    }));
    measure.current = watching.measure;
    return watching.stop;
  }, [dark]);
  useLayoutEffect(() => { measure.current?.(); }, [children]);
  const tintColor = dark ? night : look.onDark ? ink : paper;
  // Without its own outline, white glass needs a little body to be seen on a pale picture. More white only helps dark text.
  const tint = dark || look.onDark ? look.tint : Math.max(look.tint, 0.3);
  return <GlassCard surface="liquid" tint={tint} blur={0} className={`glass-card stage-liquid rounded-none ${className}`}
    // The engine softens its own rim over two pixels: cut off, the edge is sharp.
    style={{ clipPath: `inset(2px round ${Math.max(0, look.radius - 2)}px)` }}
    optics={{ tintColor, bendMode: "bezel", bendDepth: 0.3, refraction: 1.7, zoom: 1.15, dispersion: 0.5, saturation: 1.15, clearBlur: 0, clearBlurEdge: 0.2,
      light: 0, mirror: 0, rim: 0, borderAlpha: 0, outlineAlpha: 0, shadow: 0, dark: { tint, tintColor, borderAlpha: 0, outlineAlpha: 0 } }}>
    <i className="stage-liquid-light" aria-hidden="true" /><span ref={place} hidden />{children}
  </GlassCard>;
}
