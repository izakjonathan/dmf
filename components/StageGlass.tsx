"use client";

import dynamic from "next/dynamic";
import { createRef, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { GlassCard } from "@/components/glass";
import { glassInk, type Rgb } from "@/lib/glass-ink";
import { useGlassChoice } from "./GlassSwitch";

// Large, so it is only fetched when Liquid is chosen in More.
const StageLiquid = dynamic(() => import("./StageLiquid"), { ssr: false });

type Props = { picture?: string; className: string; children: ReactNode };

/** A panel or label on a band's picture, in liquid glass. `picture` is what BandPicture beside it shows; without one it is a plain card. */
export function StageGlass({ picture, className, children }: Props) {
  const liquid = useGlassChoice() === "liquid";
  if (!picture) return <div className={className + " desk-glass"}>{children}</div>;
  return liquid ? <StageLiquid key={picture} className={className}>{children}</StageLiquid>
    : <PictureGlass picture={picture} className={className}>{children}</PictureGlass>;
}

function PictureGlass({ picture, className, children }: Props & { picture: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const measure = useRef<() => void>(undefined);
  // A new ref for a new picture makes the glass copy it again, without replacing the text inside.
  const backdrop = useMemo(() => createRef<HTMLElement>(), [picture]);
  // Runs before the glass starts, so it finds the picture beside it.
  useLayoutEffect(() => {
    const glass = place.current?.parentElement;
    backdrop.current = glass ? pictureOf(glass) : null;
    if (!glass || !backdrop.current) return;
    const watching = watchInk(glass);
    measure.current = watching.measure;
    return watching.stop;
  }, [backdrop]);
  // Other words can lie on another part of the picture.
  useLayoutEffect(() => { measure.current?.(); }, [children]);
  // Small labels bend over a shorter distance than panels.
  return <GlassCard backdrop={backdrop} bezel={className === "stage-panel" ? undefined : 12} className={className}>
    <span ref={place} hidden />{children}
  </GlassCard>;
}

const pictureOf = (glass: HTMLElement) => glass.closest(".today-stage")?.querySelector<HTMLElement>(":scope > .band-picture") ?? null;

/** Keeps the tint of a panel right for the words on it. `done` runs after each measurement. */
export function watchInk(glass: HTMLElement, done?: () => void) {
  const shown = pictureOf(glass);
  let stopped = false, image: HTMLImageElement | null = null;
  const measure = () => { if (image && shown && !stopped) { fitInk(glass, shown, image); done?.(); } };
  if (shown) void loadPicture(shown).then((loaded) => { image = loaded; measure(); });
  const resize = new ResizeObserver(measure);
  resize.observe(glass);
  if (shown) resize.observe(shown);
  return { measure, stop: () => { stopped = true; resize.disconnect(); } };
}

/** The first of the picture's images that can be shown: the photo, or the gradient under it. */
async function loadPicture(shown: HTMLElement) {
  for (const [, src] of shown.style.backgroundImage.matchAll(/url\("(.*?)"\)/g)) {
    const image = new Image();
    image.src = src;
    try { await image.decode(); return image; } catch { /* the next one is underneath */ }
  }
  return null;
}

const step = 6; // One sample for this many pixels. The glass blurs the picture about as much.
function fitInk(glass: HTMLElement, shown: HTMLElement, image: HTMLImageElement) {
  const stage = shown.getBoundingClientRect();
  const width = Math.ceil(stage.width / step), height = Math.ceil(stage.height / step);
  if (!width || !height) return;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  // As `background: center / cover` draws it, or around the point the band or the venue chose
  const [x, y] = (shown.style.backgroundPosition.match(/[\d.]+(?=%)/g) ?? [50, 50]).map((part) => Number(part) / 100);
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  ctx.drawImage(image, (width - w) * x, (height - h) * y, w, h);
  const { data } = ctx.getImageData(0, 0, width, height);

  const behind: Rgb[] = [];
  const words = document.createTreeWalker(glass, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (words.nextNode()) {
    if (!words.currentNode.textContent?.trim() || words.currentNode.parentElement?.closest("button, a, .glass-lens")) continue;
    range.selectNodeContents(words.currentNode);
    for (const box of range.getClientRects()) {
      // One sample more on each side, for the bend
      const from = (at: number) => Math.max(0, Math.floor(at / step) - 1), to = (at: number, end: number) => Math.min(end, Math.ceil(at / step) + 1);
      for (let y = from(box.top - stage.top); y < to(box.bottom - stage.top, height); y++)
        for (let x = from(box.left - stage.left); x < to(box.right - stage.left, width); x++) {
          const i = (y * width + x) * 4;
          behind.push([data[i], data[i + 1], data[i + 2]]);
        }
    }
  }
  const { light, dark, lightText } = glassInk(behind);
  glass.style.setProperty("--tint-light", light + "%");
  glass.style.setProperty("--tint-dark", dark + "%");
  if (lightText) glass.dataset.lightText = lightText; else delete glass.dataset.lightText;
}
