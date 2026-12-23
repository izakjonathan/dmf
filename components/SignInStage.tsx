"use client";

import { useRef, type ReactNode } from "react";
import { GlassCard } from "@/components/glass";
import { bandGradient } from "@/lib/band-gradient";

/** The sign-in page: one glass card on a full-screen picture, made the same way as the pictures of the bands. */
export function SignInStage({ children }: { children: ReactNode }) {
  const picture = useRef<HTMLDivElement>(null);
  return <>
    <div ref={picture} className="gate-picture" aria-hidden="true" style={{ backgroundImage: `url("${bandGradient("f1bbcd88", "orange")}")` }} />
    <GlassCard backdrop={picture} bezel={36} className="gate-card" aria-labelledby="gate-title">{children}</GlassCard>
  </>;
}
