"use client";

import { useState } from "react";
import { read, write } from "@/lib/guide-memory";

const greetedKey = "stagebook-guide-greeted";

/** Offers the guides once on each device, at the top of the first page. */
export function GuideWelcome({ onStart, onList }: { onStart: () => void; onList: () => void }) {
  const [show, setShow] = useState(() => !read(greetedKey).length);
  if (!show) return null;
  const greeted = () => { write(greetedKey, ["yes"]); setShow(false); };
  return <section className="guide-welcome desk-card" aria-labelledby="guide-welcome-title">
    <div className="row-what"><strong id="guide-welcome-title">New to Stagebook?</strong></div>
    <div>
      <button type="button" className="desk-soft" onClick={() => { greeted(); onStart(); }}>Take the tour</button>
      <button type="button" className="desk-soft" onClick={() => { greeted(); onList(); }}>All guides</button>
      <button type="button" className="guide-hide" onClick={greeted}>Hide</button>
    </div>
  </section>;
}
