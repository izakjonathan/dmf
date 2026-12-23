"use client";

import { useEffect, useState } from "react";

/** Gives the phone's browser bar the page's own background, in light and in dark. */
export function ViewportTheme() {
  const [color, setColor] = useState("");

  useEffect(() => {
    const update = () => setColor(getComputedStyle(document.documentElement).backgroundColor);
    update();
    const watch = new MutationObserver(update);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-scheme"] });
    return () => watch.disconnect();
  }, []);

  return color ? <meta name="theme-color" content={color} /> : null;
}
