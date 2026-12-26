"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fullTour, guides, type Guide, type GuideStep } from "@/lib/guides";
import { CalmDialog, chevron } from "./CalmBookings";
import { WorkspaceIcon } from "./WorkspaceChrome";
import { openDialog } from "./openDialog";

const doneKey = "stagebook-guides-done", greetedKey = "stagebook-guide-greeted";
const read = (key: string): string[] => { try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } };
const write = (key: string, value: string[]) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

/** Offers the guides once on each device, at the top of the first page. */
export function GuideWelcome({ onStart, onList }: { onStart: () => void; onList: () => void }) {
  const [show, setShow] = useState(() => !read(greetedKey).length);
  if (!show) return null;
  const greeted = () => { write(greetedKey, ["yes"]); setShow(false); };
  return <section className="guide-welcome desk-card" aria-labelledby="guide-welcome-title">
    <div className="row-what"><strong id="guide-welcome-title">New to Stagebook?</strong><small>Get a short tour, or see how one thing is done.</small></div>
    <div>
      <button type="button" className="desk-soft" onClick={() => { greeted(); onStart(); }}>Take the tour</button>
      <button type="button" className="desk-soft" onClick={() => { greeted(); onList(); }}>All guides</button>
      <button type="button" className="guide-hide" onClick={greeted}>Hide</button>
    </div>
  </section>;
}

type Go = (page: NonNullable<GuideStep["page"]>) => void;

/** The list of guides, and the guide that is running. `open` is "list" or the id of a guide. */
export function Guides({ open, wide, onOpen, onClose, onGo, onNew }: {
  open: string; wide: boolean; onOpen: (id: string) => void; onClose: () => void; onGo: Go; onNew: () => void;
}) {
  const [done, setDone] = useState(() => read(doneKey));
  const all = guides(wide), full = fullTour(wide);
  const running = open === full.id ? full : all.find((guide) => guide.id === open);
  const finish = (id: string) => {
    const next = [...new Set([...done, id])];
    write(doneKey, next);
    setDone(next);
  };
  if (running) return <Tour key={running.id} guide={running} onGo={onGo} onClose={onClose} onPart={finish} onDone={() => {
    finish(running.steps.at(-1)?.part?.id ?? running.id);
    if (running.finish) { onClose(); onNew(); } else onOpen("list");
  }} />;
  if (open !== "list") return null;
  const finished = all.filter((guide) => done.includes(guide.id)).length;
  return <CalmDialog label="Show me how" onClose={onClose}>
    <div className="guide-list">
      <h2>Show me how</h2>
      <div className="guide-progress">
        <span aria-hidden="true"><i style={{ width: `${finished / all.length * 100}%` }} /></span>
        <p>{finished} of {all.length} done</p>
      </div>
      <div className="guide-full">
        <button type="button" className="calm-primary" aria-describedby="guide-full-about" onClick={() => onOpen(full.id)}>{full.title}</button>
        <p id="guide-full-about">{full.about}</p>
      </div>
      <ul>{all.map((guide) => <li key={guide.id}><button type="button" className="insights-row" onClick={() => onOpen(guide.id)}>
        <span className="guide-mark" data-done={done.includes(guide.id) || undefined}>{done.includes(guide.id)
          ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Done"><path d="m5 12 5 5 9-10" /></svg>
          : <WorkspaceIcon name="help" />}</span>
        <span className="row-what"><strong>{guide.title}</strong><small>{guide.about}</small></span>{chevron("right")}
      </button></li>)}</ul>
    </div>
  </CalmDialog>;
}

const gap = 8, edge = 16;
const seen = (element: Element) => { const { width, height } = element.getBoundingClientRect(); return width > 0 && height > 0; };
function find(target?: string) {
  for (const part of target?.split(", ") ?? []) {
    const match = Array.from(document.querySelectorAll<HTMLElement>(part)).find(seen);
    if (match) return match;
  }
}

/** Dims the page except for one thing, and moves along from step to step. Nothing underneath can be pressed meanwhile. */
function Tour({ guide, onGo, onClose, onPart, onDone }: { guide: Guide; onGo: Go; onClose: () => void; onPart: (id: string) => void; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), light = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const go = useRef(onGo);
  go.current = onGo;
  const step = guide.steps[index], last = index === guide.steps.length - 1;
  // One line for each step, or for each part of the full tour, which has too many steps for that.
  const parts = [...new Set(guide.steps.map((each) => each.part?.id))], full = parts.length > 1;
  const lines = full ? parts.length : guide.steps.length, reached = full ? parts.indexOf(step.part?.id) : index;
  function forward() {
    if (last) return onDone();
    if (step.part && step.part.id !== guide.steps[index + 1].part?.id) onPart(step.part.id);
    setIndex(index + 1);
  }

  useLayoutEffect(() => {
    const element = dialog.current!;
    openDialog(element);
    return () => element.close();
  }, []);

  // The page of the last step that named one stays open for the steps after it.
  const page = step.page;
  useEffect(() => { if (page) go.current(page); }, [page]);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, last = 0, scrolled: HTMLElement | undefined;
    const spot = light.current!, box = card.current!;
    // Follows the page while it slides in, scrolls or is turned, instead of measuring once.
    const follow = (time: number) => {
      // A fifth of the way per 60 Hz frame, and the same speed on a 120 Hz screen.
      const pull = 1 - 0.8 ** (Math.min(64, last ? time - last : 1000 / 60) / (1000 / 60));
      last = time;
      const { innerWidth: width, innerHeight: height } = window;
      const target = find(step.target);
      if (target && target !== scrolled) {
        const tall = target.getBoundingClientRect().height > height * 0.5;
        // Things in the bars stay where they are; scrolling to them would only move the page behind.
        if (!target.closest(".calm-bar, .control-tabbar")) {
          target.style.scrollMarginTop = "104px";
          target.scrollIntoView({ block: tall ? "start" : "center", behavior: still ? "auto" : "smooth" });
          target.style.scrollMarginTop = "";
        }
        scrolled = target;
      }
      const rect = target?.getBoundingClientRect();
      const area = rect && { left: Math.max(4, rect.left - gap), top: Math.max(4, rect.top - gap), right: Math.min(width - 4, rect.right + gap), bottom: Math.min(height - 4, rect.bottom + gap) };
      const want = area ? [area.left, area.top, Math.max(0, area.right - area.left), Math.max(0, area.bottom - area.top)] : [width / 2, height / 2, 0, 0];
      const cardWidth = box.offsetWidth, cardHeight = box.offsetHeight;
      let left = (width - cardWidth) / 2, top = (height - cardHeight) / 2;
      if (area) {
        const middle = (area.left + area.right) / 2 - cardWidth / 2;
        const fits = (side: number) => side >= cardWidth + edge * 2;
        if (height - area.bottom >= cardHeight + edge * 2) [left, top] = [middle, area.bottom + edge];
        else if (area.top >= cardHeight + edge * 2) [left, top] = [middle, area.top - cardHeight - edge];
        else if (fits(width - area.right)) [left, top] = [area.right + edge, area.top];
        else if (fits(area.left)) [left, top] = [area.left - cardWidth - edge, area.top];
        else [left, top] = [middle, height - cardHeight - edge];
      }
      want.push(Math.min(Math.max(edge, left), width - cardWidth - edge), Math.min(Math.max(edge, top), height - cardHeight - edge));
      const now = place.current;
      const next = want.map((value, part) => still || !now ? value : Math.abs(value - now[part]) < 0.5 ? value : now[part] + (value - now[part]) * pull);
      if (!now || next.some((value, part) => value !== now[part])) {
        const [x, y, w, h, cardX, cardY] = next;
        Object.assign(spot.style, { transform: `translate(${x}px, ${y}px)`, width: `${w}px`, height: `${h}px` });
        box.style.transform = `translate(${cardX}px, ${cardY}px)`;
        place.current = next;
      }
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [step]);
  const place = useRef<number[]>(undefined);

  return <dialog ref={dialog} className="guide-tour" aria-labelledby="guide-step-title" aria-describedby="guide-step-text"
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onKeyDown={(event) => {
      if (event.key === "ArrowRight" && !last) forward();
      else if (event.key === "ArrowLeft" && index) setIndex(index - 1);
    }}>
    <div ref={light} className="guide-light" aria-hidden="true" />
    <div ref={card} className="guide-card">
      <div key={index} className="guide-words">
        <p>{step.part?.title ?? guide.title}<span>{index + 1} of {guide.steps.length}</span></p>
        <h2 id="guide-step-title" ref={heading} tabIndex={-1}>{step.title}</h2>
        <p id="guide-step-text">{step.text}</p>
      </div>
      <ol className="guide-dots" aria-hidden="true">{Array.from({ length: lines }, (_, line) => <li key={line} data-on={line <= reached || undefined} />)}</ol>
      <div className="guide-buttons">
        <button type="button" className="guide-hide" onClick={onClose}>Stop</button>
        {index > 0 && <button type="button" className="desk-soft" onClick={() => setIndex(index - 1)}>Back</button>}
        <button type="button" className="calm-primary" onClick={forward}>{last ? guide.finish?.label ?? "Done" : "Next"}</button>
      </div>
    </div>
  </dialog>;
}
