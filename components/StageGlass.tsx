"use client";

import dynamic from "next/dynamic";
import { createRef, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { GlassCard } from "@/components/glass";
import type { GlassChoice } from "@/lib/glass-choice";
import { glassInk, materials, type Rgb } from "@/lib/glass-ink";
import { useGlassChoice } from "./GlassSwitch";

// Large, so it is only fetched when Liquid is chosen in More.
const StageLiquid = dynamic(() => import("./StageLiquid"), { ssr: false });

type Props = { picture?: string; className: string; children: ReactNode };

/** A panel or label on a band's picture, in liquid glass. `picture` is what BandPicture beside it shows; without one it is a plain card. */
export function StageGlass({ picture, className, children }: Props) {
  const choice = useGlassChoice();
  if (!picture) return <div className={className + " desk-glass"}>{children}</div>;
  return choice === "liquid" ? <StageLiquid key={picture} className={className}>{children}</StageLiquid>
    : <PictureGlass choice={choice} picture={picture} className={className}>{children}</PictureGlass>;
}

function PictureGlass({ choice, picture, className, children }: Props & { choice: GlassChoice; picture: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const measure = useRef<() => void>(undefined);
  // A new ref for a new picture makes the glass copy it again, without replacing the text inside.
  const backdrop = useMemo(() => createRef<HTMLElement>(), [picture]);
  // Runs before the glass starts, so it finds the picture beside it.
  useLayoutEffect(() => {
    const glass = place.current?.parentElement;
    backdrop.current = glass ? pictureOf(glass) : null;
    if (!glass || !backdrop.current) return;
    const watching = watchInk(glass, choice);
    measure.current = watching.measure;
    return watching.stop;
  }, [backdrop, choice]);
  // Other words can lie on another part of the picture.
  useLayoutEffect(() => { measure.current?.(); }, [children]);
  // Small labels bend over a shorter distance than panels.
  return <GlassCard backdrop={backdrop} bezel={className === "stage-panel" ? undefined : 12} className={className}>
    <span ref={place} hidden />{children}
  </GlassCard>;
}

const pictureOf = (glass: HTMLElement) => glass.closest(".today-stage")?.querySelector<HTMLElement>(":scope > .band-picture") ?? null;

/** Keeps the tint of a panel right for the words on it. `done` runs after each measurement. */
export function watchInk(glass: HTMLElement, choice: GlassChoice, done?: () => void) {
  const shown = pictureOf(glass);
  let stopped = false, image: HTMLImageElement | null = null;
  const measure = () => { if (image && shown && !stopped) { fitInk(glass, shown, image, choice); done?.(); } };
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

/** What is left of the picture behind a glass that blurs it: the average of the samples around each one. */
function soften(data: Uint8ClampedArray, width: number, height: number, reach: number) {
  if (!reach) return;
  for (const [across, along, next, line] of [[height, width, 4, width * 4], [width, height, width * 4, 4]]) {
    const row = new Float32Array(along);
    for (let a = 0; a < across; a++) for (let part = 0; part < 3; part++) {
      const start = a * line + part;
      for (let i = 0; i < along; i++) row[i] = data[start + i * next];
      for (let i = 0; i < along; i++) {
        let sum = 0, count = 0;
        for (let j = Math.max(0, i - reach); j <= Math.min(along - 1, i + reach); j++) { sum += row[j]; count++; }
        data[start + i * next] = sum / count;
      }
    }
  }
}

const step = 6; // One sample for this many pixels. The glass blurs the picture about as much.
function fitInk(glass: HTMLElement, shown: HTMLElement, image: HTMLImageElement, choice: GlassChoice) {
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
  soften(data, width, height, Math.round(materials[choice].blur / step));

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
  const { light, dark, lightText } = glassInk(behind, choice);
  glass.style.setProperty("--tint-light", light + "%");
  glass.style.setProperty("--tint-dark", dark + "%");
  if (lightText) glass.dataset.lightText = lightText; else delete glass.dataset.lightText;
}
