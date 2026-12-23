"use client";

import { createRef, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { GlassCard } from "@/components/glass";

type Props = { picture?: string; className: string; children: ReactNode };

/** A panel or label on a band's picture, in liquid glass. `picture` is what BandPicture beside it shows; without one it is a plain card. */
export function StageGlass({ picture, className, children }: Props) {
  return picture ? <PictureGlass picture={picture} className={className}>{children}</PictureGlass>
    : <div className={className + " desk-glass"}>{children}</div>;
}

function PictureGlass({ picture, className, children }: Props & { picture: string }) {
  const place = useRef<HTMLSpanElement>(null);
  // A new ref for a new picture makes the glass copy it again, without replacing the text inside.
  const backdrop = useMemo(() => createRef<HTMLElement>(), [picture]);
  // Runs before the glass starts, so it finds the picture beside it.
  useLayoutEffect(() => {
    backdrop.current = place.current?.closest(".today-stage, .tile-picture")?.querySelector<HTMLElement>(":scope > .band-picture") ?? null;
  }, [backdrop]);
  // Small labels bend over a shorter distance than panels.
  return <GlassCard backdrop={backdrop} bezel={className === "stage-panel" ? undefined : 12} className={className}>
    <span ref={place} hidden />{children}
  </GlassCard>;
}
