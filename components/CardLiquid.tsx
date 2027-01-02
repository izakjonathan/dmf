"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GlassLayer, type GlassOptics } from "./liquid-glass/glass-layer";

// The same cards as the other glasses (app/taste.css).
const cards = ".shell .content :is(.light-card, .desk-card, .desk-portal-card, .payment-history-cards, .board-find, .month-step, .side-stage, .night-also, .dash-next, .page-tabs, .desk-segments, .calm-head .desk-soft, .insights-period)";
const inside = ":is(.light-card, .desk-card, .desk-portal-card) *, dialog *";
// The lens only bends the picture. The tint and the light lie over it, in app/taste.css.
const optics: GlassOptics = { bendMode: "bezel", bendDepth: 0.3, refraction: 1.7, zoom: 1.15, dispersion: 0.5, saturation: 1.15, clearBlur: 0, clearBlurEdge: 0.2,
  light: 0, mirror: 0, rim: 0, borderAlpha: 0, outlineAlpha: 0, shadow: 0, dark: { tint: 0, borderAlpha: 0, outlineAlpha: 0 } };

function findCards() {
  return [...document.querySelectorAll<HTMLElement>(cards)].filter((card) => {
    if (card.matches(inside)) return false;
    // A lens would scroll away with what it lies under.
    const { overflowX, overflowY } = getComputedStyle(card);
    return !/auto|scroll/.test(overflowX + overflowY);
  });
}

/**
 * The liquid glass of components/liquid-glass (WebGL) under every card, loaded only when Liquid is chosen in More.
 * It bends the picture behind the page and nothing else, so no bookings or payments are ever drawn into it.
 * That picture stands beside <body>, so the labels on a band's picture (StageLiquid) never read it.
 */
export function CardLiquid() {
  const [found, setFound] = useState<HTMLElement[]>([]);
  useEffect(() => {
    // By hand: React puts what it is given for <html> in <body>.
    const picture = document.createElement("div");
    picture.className = "page-picture";
    picture.setAttribute("aria-hidden", "true");
    document.documentElement.append(picture);
    let frame = 0;
    const look = () => { frame = 0; const next = findCards(); setFound((was) => was.length === next.length && was.every((card, i) => card === next[i]) ? was : next); };
    const soon = () => { frame ||= requestAnimationFrame(look); };
    soon();
    const observer = new MutationObserver(soon);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { picture.remove(); observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return found.map((card) => createPortal(<span className="card-lens" data-glass-host="" data-glass-skip="" aria-hidden="true">
    <GlassLayer material="clear" surface="liquid" tint={0} blur={0} swell={false} backdrop="html" except="body" optics={optics} />
  </span>, card, keyOf(card)));
}

const keys = new WeakMap<HTMLElement, string>();
let last = 0;
function keyOf(card: HTMLElement) {
  let key = keys.get(card);
  if (!key) keys.set(card, key = String(++last));
  return key;
}
