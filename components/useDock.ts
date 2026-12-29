"use client";

import { useLayoutEffect, type RefObject } from "react";

/** The dock keeps its place, speed and lift here, so a page change in the middle of a tap does not restart the spring. */
const motions = new WeakMap<HTMLElement, { x: number; speed: number; lift: number; lifting: number }>();

/**
 * The phone's dock moves like the tab bar of iOS 27. The capsule springs to the next page, lifts while a finger holds it,
 * follows a finger that slides along the dock, and opens the page it is let go on.
 * With Reduce Motion on it still glides, as the owner asked, but without lifting, stretching or springing back.
 */
export function useDock(dock: RefObject<HTMLElement | null>, page: string, ready: boolean) {
  useLayoutEffect(() => {
    const bar = dock.current, pill = bar?.querySelector<HTMLElement>(".calm-tab-pill");
    if (!bar || !pill || !ready) return;
    const more = document.getElementById("control-more");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const buttons = [...bar.querySelectorAll<HTMLButtonElement>(":scope > button")];
    let { x, speed, lift, lifting } = motions.get(bar) ?? { x: NaN, speed: 0, lift: 0, lifting: 0 };
    let target = 0, width = 0;
    let frame = 0, last = 0, held = false, start: number | undefined, dragging = false, draggedAt = -Infinity;

    // A blue button, a black card or a picture right behind the clear glass makes the labels hard to read.
    // Only then the glass turns milky. Everywhere else it stays as clear as it is.
    let looked = 0, look = 0;
    const paper = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const light = (color: string) => {
      if (!paper) return undefined;
      paper.clearRect(0, 0, 1, 1); paper.fillStyle = color; paper.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = paper.getImageData(0, 0, 1, 1).data;
      if (a < 200) return undefined;
      const part = (value: number) => (value /= 255) <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      return 0.2126 * part(r) + 0.7152 * part(g) + 0.0722 * part(b);
    };
    const behind = () => {
      look = 0; looked = performance.now();
      const box = bar.getBoundingClientRect();
      if (!box.height) return;
      const bright = document.documentElement.dataset.scheme === "light";
      const strong = buttons.some((_, index) => [0.25, 0.75].some((height) => {
        for (const item of document.elementsFromPoint(box.left + box.width * (index + 0.5) / buttons.length, box.top + box.height * height)) {
          if (bar.contains(item)) continue;
          const style = getComputedStyle(item);
          if (item.classList.contains("stage-frame") || item.querySelector(":scope > .stage-frame")) return true;
          const found = light(style.backgroundColor);
          if (found !== undefined) return bright ? found < 0.4 : found > 0.1;
        }
        return false;
      }));
      bar.toggleAttribute("data-over", strong);
    };
    const looking = () => { if (!look) look = window.setTimeout(behind, Math.max(0, 90 - (performance.now() - looked))); };

    const nearest = (at = x) => buttons.reduce((best, button) =>
      Math.abs(button.offsetLeft - at) < Math.abs(best.offsetLeft - at) ? button : best);
    const paint = () => {
      const stretch = calm.matches ? 0 : Math.min(0.2, Math.abs(speed) / 9000);
      pill.style.transform = `translate(${x}px, ${buttons[0].offsetTop}px) scale(${1 + lift * 0.12 + stretch}, ${1 + lift * 0.14 - stretch * 0.4})`;
      bar.style.setProperty("--lift", lift.toFixed(3));
      bar.style.setProperty("--grow", held && !calm.matches ? "1.02" : "1");
      const under = nearest();
      for (const button of buttons) button.toggleAttribute("data-under", button === under);
    };
    const tick = (now: number) => {
      frame = 0;
      // Small fixed steps, so a slow frame never throws the capsule past the dock.
      for (let left = Math.min(64, now - last || 16); left > 0; left -= 4) {
        const step = Math.min(4, left) / 1000, away = target - x;
        speed += (away * (dragging ? 900 : 250) - speed * (dragging ? 60 : calm.matches ? 32 : 23)) * step;
        x += speed * step;
        const wanted = calm.matches ? 0 : held || Math.abs(target - x) > width * 0.3 ? 1 : 0;
        lifting += ((wanted - lift) * 380 - lifting * 30) * step;
        lift += lifting * step;
      }
      last = now;
      const still = !held && Math.abs(target - x) < 0.3 && Math.abs(speed) < 4 && Math.abs(lift) < 0.004 && Math.abs(lifting) < 0.05;
      if (still) { x = target; speed = 0; lift = 0; lifting = 0; }
      paint();
      if (!still) frame = requestAnimationFrame(tick);
    };
    const move = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };
    const rest = () => {
      const open = more?.matches(":popover-open") ? buttons.at(-1) : undefined;
      const active = open ?? buttons.find((button) => button.getAttribute("aria-current") === "page");
      bar.dataset.pill = active?.offsetWidth ? "on" : "off";
      if (!active?.offsetWidth) return;
      target = active.offsetLeft;
      width = active.offsetWidth;
      Object.assign(pill.style, { width: width + "px", height: active.offsetHeight + "px" });
      if (Number.isNaN(x)) { x = target; paint(); } else move();
    };
    const resized = new ResizeObserver(() => { if (!frame && !held) { x = NaN; rest(); } });
    rest();
    const watch = requestAnimationFrame(() => { resized.observe(bar); });
    // The page also changes height when something opens or its numbers arrive.
    const grown = new ResizeObserver(looking);
    const content = document.getElementById("workspace-content");
    if (content) grown.observe(content);
    window.addEventListener("scroll", looking, { passive: true });
    looking();

    const press = (event: PointerEvent) => {
      const button = (event.target as Element).closest("button");
      if (!event.isPrimary || event.button || !button) return;
      held = true; start = event.clientX; dragging = false;
      target = button.offsetLeft;
      move();
    };
    const slide = (event: PointerEvent) => {
      if (start === undefined || !held) return;
      if (!dragging && Math.abs(event.clientX - start) < 8) return;
      if (!dragging) { dragging = true; bar.setPointerCapture(event.pointerId); }
      const edge = bar.getBoundingClientRect().left;
      target = Math.max(buttons[0].offsetLeft, Math.min(buttons.at(-1)!.offsetLeft, event.clientX - edge - width / 2));
      move();
    };
    const release = (event: PointerEvent) => {
      if (!held) return;
      held = false; start = undefined;
      if (dragging) {
        dragging = false;
        draggedAt = event.timeStamp;
        // The finger decides the page; the capsule carries on from where it is.
        const choice = nearest(target);
        if (event.type === "pointerup" && choice.getAttribute("aria-current") !== "page") { target = choice.offsetLeft; choice.click(); } else rest();
      } else if (event.type !== "pointerup") rest();
      // A tap: the click that follows changes the page. When it does not, the capsule goes back.
      else window.setTimeout(() => { if (!held) rest(); }, 120);
      move();
    };
    // The browser may add a click of its own after a slide.
    const click = (event: MouseEvent) => { if (event.isTrusted && event.timeStamp - draggedAt < 400) { event.preventDefault(); event.stopPropagation(); } };
    const toggled = () => { if (!held) rest(); };

    bar.addEventListener("pointerdown", press);
    bar.addEventListener("pointermove", slide);
    bar.addEventListener("pointerup", release);
    bar.addEventListener("pointercancel", release);
    bar.addEventListener("click", click, true);
    more?.addEventListener("toggle", toggled);
    return () => {
      motions.set(bar, { x, speed, lift, lifting });
      cancelAnimationFrame(frame);
      cancelAnimationFrame(watch);
      resized.disconnect();
      grown.disconnect();
      window.clearTimeout(look);
      window.removeEventListener("scroll", looking);
      bar.removeEventListener("pointerdown", press);
      bar.removeEventListener("pointermove", slide);
      bar.removeEventListener("pointerup", release);
      bar.removeEventListener("pointercancel", release);
      bar.removeEventListener("click", click, true);
      more?.removeEventListener("toggle", toggled);
    };
  }, [dock, page, ready]);
}
