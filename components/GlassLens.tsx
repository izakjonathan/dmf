"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The lens of the top bar and the phone's tab bar, from Timeantal's liquid glass dock: what lies behind the bar is bent at its edge.
 * Safari can't bend the real page behind an element, so a small, inert copy of the part under the bar is bent instead.
 * An iPhone scrolls ahead of scripts, so a moving page is shown through the browser's own blur, and bent once it is still.
 * Put it first in the bar. Each bar has its own fixed filter name, which Safari needs.
 */
const opticalScale = 24, strength = 0.7, guard = 220;
const skipped = "script, iframe, object, embed, video, audio, img, source, dialog, [popover], [data-glass-ignore]";
type Lens = { width: number; height: number; image: string; reflection: string; scattering: string };

function smoothstep(from: number, to: number, value: number) {
  const step = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return step * step * (3 - 2 * step);
}

/** How far each pixel of a bar with these corners bends what is behind it, where it glints and where it scatters light. */
function drawLens(width: number, height: number, corner: number): Lens | undefined {
  const density = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const w = Math.round(width * density), h = Math.round(height * density);
  const canvases = [0, 1, 2].map(() => Object.assign(document.createElement("canvas"), { width: w, height: h }));
  const contexts = canvases.map((canvas) => canvas.getContext("2d"));
  if (contexts.some((context) => !context)) return;
  const [bend, gleam, diffuse] = contexts.map((context) => context!.createImageData(w, h));
  const radius = Math.min(height / 2, corner), shoulder = radius * 0.78, most = radius * 0.23;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = (x + 0.5) / density, py = (y + 0.5) / density;
    const sx = Math.sign(px - width / 2), sy = Math.sign(py - height / 2);
    const cx = Math.abs(px - width / 2) - (width / 2 - radius), cy = Math.abs(py - height / 2) - (height / 2 - radius);
    const dx = Math.max(0, cx), dy = Math.max(0, cy), length = Math.hypot(dx, dy);
    const distance = radius - length - Math.min(0, Math.max(cx, cy));
    const nx = length ? sx * dx / length : cx > cy ? sx : 0, ny = length ? sy * dy / length : cx > cy ? 0 : sy;
    const centre = smoothstep(0, shoulder, distance), pull = most * (1 - centre), at = (y * w + x) * 4;
    bend.data[at] = Math.round(127.5 + (-nx * pull - (px - width / 2) * 0.012 * centre) * 255 / opticalScale);
    bend.data[at + 1] = Math.round(127.5 + (-ny * pull - (py - height / 2) * 0.028 * centre) * 255 / opticalScale);
    bend.data[at + 2] = 128;
    bend.data[at + 3] = 255;
    if (distance < 0) continue;
    diffuse.data.fill(255, at, at + 3);
    diffuse.data[at + 3] = Math.round(smoothstep(radius * 0.16, radius * 0.64, distance) * 255);
    const facing = Math.max(0, -0.54 * nx - 0.84 * ny), opposite = Math.max(0, 0.54 * nx + 0.84 * ny);
    const surface = Math.max(0, Math.min(0.993, 1 - distance / shoulder));
    const fresnel = 0.04 + 0.96 * (1 - Math.sqrt(1 - surface ** 2)) ** 5;
    const rim = Math.exp(-(((distance - 0.85) / 0.77) ** 2)), inner = Math.exp(-(((distance - 3.5) / 1.8) ** 2));
    const white = rim * (0.04 + 0.48 * facing + 0.19 * opposite) + inner * 0.1 * opposite + fresnel * 0.1;
    const shade = Math.exp(-(((distance - 1.9) / 1.1) ** 2)) * opposite * 0.17;
    gleam.data.fill(white > shade ? 255 : 24, at, at + 3);
    gleam.data[at + 3] = Math.round(Math.min(0.67, Math.max(white, shade)) * 255);
  }
  [bend, gleam, diffuse].forEach((data, index) => contexts[index]!.putImageData(data, 0, 0));
  const [image, reflection, scattering] = canvases.map((canvas) => canvas.toDataURL("image/png"));
  return { width, height, image, reflection, scattering };
}

type Box = { left: number; top: number; width: number; height: number };
function place(copy: HTMLElement, box: Box, origin: { left: number; top: number }) {
  Object.assign(copy.style, { position: "absolute", left: box.left - origin.left + "px", top: box.top - origin.top + "px", width: box.width + "px", height: box.height + "px",
    maxWidth: "none", minWidth: "0", minHeight: "0", margin: "0", boxSizing: "border-box", transform: "none", animation: "none", transition: "none", pointerEvents: "none" });
  return copy;
}
/** Nothing in the copy can be found, focused, sent or run. What someone types is left out. */
function defuse(copy: HTMLElement) {
  copy.querySelectorAll(skipped).forEach((node) => node.remove());
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    for (const { name } of Array.from(node.attributes))
      if (/^(on|aria-)/i.test(name) || /^(id|name|for|href|form|formaction|action|value|placeholder|autofocus|contenteditable|role|title|tabindex)$/i.test(name)) node.removeAttribute(name);
    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) node.value = "";
  }
  return copy;
}
/** Copies only what is near the bar. A tall element is copied empty, with just the children that are near. */
function copyNear(element: Element, low: number, high: number, origin: { left: number; top: number }): HTMLElement | undefined {
  if (!(element instanceof HTMLElement) || element.matches(skipped)) return;
  const box = element.getBoundingClientRect();
  if (box.bottom < low || box.top > high || !box.width || !box.height) return;
  if (box.height < guard * 1.5 || !element.children.length) return place(defuse(element.cloneNode(true) as HTMLElement), box, origin);
  const top = Math.max(box.top, low - 40), bottom = Math.min(box.bottom, high + 40);
  const copy = place(defuse(element.cloneNode(false) as HTMLElement), { left: box.left, top, width: box.width, height: bottom - top }, origin);
  Object.assign(copy.style, { padding: "0", border: "0", display: "block", overflow: "visible" });
  for (const child of element.children) {
    const inner = copyNear(child, low, high, { left: box.left, top });
    if (inner) copy.append(inner);
  }
  return copy;
}

export function GlassLens({ name, source }: { name: "glass-top" | "glass-bottom"; source: string }) {
  const layers = useRef<HTMLSpanElement>(null), mirror = useRef<HTMLSpanElement>(null);
  const [lens, setLens] = useState<Lens>();
  useEffect(() => {
    const bar = layers.current?.parentElement, copyRoom = mirror.current, page = document.querySelector(source);
    if (!bar || !copyRoom || !page) return;
    const reduce = window.matchMedia("(prefers-reduced-transparency: reduce)");
    let frame = 0, still = 0, dirty = true, size = "", builtAt = Infinity, copies: { copy: HTMLElement; offset: number }[] = [];
    const moving = () => layers.current?.hasAttribute("data-moving");
    const draw = () => {
      frame = 0;
      if (moving()) return;
      const glass = bar.getBoundingClientRect(), width = Math.round(glass.width), height = Math.round(glass.height);
      if (!width || !height || reduce.matches || document.querySelector("dialog[open]")) return;
      if (size !== width + "x" + height) {
        size = width + "x" + height;
        setLens(drawLens(width, height, parseFloat(getComputedStyle(bar).borderTopLeftRadius) || height / 2));
      }
      const top = page.getBoundingClientRect().top;
      if (dirty || Math.abs(top - builtAt) > guard / 2) {
        dirty = false;
        builtAt = top;
        copies = [];
        for (const child of page.children) {
          const copy = copyNear(child, glass.top - guard, glass.bottom + guard, glass);
          if (copy) copies.push({ copy, offset: parseFloat(copy.style.top) - top });
        }
        copyRoom.replaceChildren(...copies.map(({ copy }) => copy));
      }
      for (const { copy, offset } of copies) copy.style.top = offset + top + "px";
    };
    const soon = () => { frame ||= requestAnimationFrame(draw); };
    const again = () => { dirty = true; soon(); };
    const animating = () => page.getAnimations({ subtree: true }).some((animation) =>
      animation.playState === "running" && Number.isFinite(animation.effect?.getComputedTiming().endTime));
    const settle = () => {
      if (animating()) { still = window.setTimeout(settle, 60); return; }
      layers.current?.removeAttribute("data-moving");
      again();
    };
    const move = () => {
      layers.current?.setAttribute("data-moving", "");
      window.clearTimeout(still);
      still = window.setTimeout(settle, 120);
    };
    // A counting amount changes on every frame. It is copied when it is done.
    const counting = ({ target }: MutationRecord) => (target instanceof Element ? target : target.parentElement)?.closest(".calm-count");
    const resized = new ResizeObserver(again), changed = new MutationObserver((records) => { if (!records.every(counting)) again(); });
    resized.observe(bar);
    window.addEventListener("resize", again);
    resized.observe(page);
    changed.observe(page, { subtree: true, childList: true, attributes: true, characterData: true });
    document.addEventListener("scroll", move, { passive: true, capture: true });
    page.addEventListener("animationstart", move);
    document.addEventListener("transitionend", again, true);
    soon();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(still);
      window.removeEventListener("resize", again);
      resized.disconnect();
      changed.disconnect();
      document.removeEventListener("scroll", move, true);
      page.removeEventListener("animationstart", move);
      document.removeEventListener("transitionend", again, true);
      copyRoom.replaceChildren();
    };
  }, [source]);
  const area = lens && { x: 0, y: 0, width: lens.width, height: lens.height, preserveAspectRatio: "none" };

  return <span ref={layers} className="glass-lens" data-on={lens ? "" : undefined} aria-hidden="true">
    {lens && <svg width="0" height="0" focusable="false"><defs>
      <filter id={name} x="0" y="0" width={lens.width} height={lens.height} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feImage href={lens.image} {...area} result="map" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="0.65" edgeMode="duplicate" result="polished" />
        <feDisplacementMap in="polished" in2="map" scale={opticalScale * strength} xChannelSelector="R" yChannelSelector="G" result="refracted" />
        <feGaussianBlur in="refracted" stdDeviation="2.35" edgeMode="duplicate" result="scattered" />
        <feImage href={lens.scattering} {...area} result="diffusion" />
        <feComposite in="scattered" in2="diffusion" operator="in" result="centre" />
        <feMerge><feMergeNode in="refracted" /><feMergeNode in="centre" /></feMerge>
      </filter></defs></svg>}
    <span className="glass-native" />
    <span className="glass-sample" style={lens && { filter: `url(#${name}) saturate(112%)` }}><span ref={mirror} inert /></span>
    <span className="glass-tint" />
    {lens && <span className="glass-rim" style={{ backgroundImage: `url("${lens.reflection}")` }} />}
  </span>;
}
