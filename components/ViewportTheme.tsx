"use client";

import { useEffect, useState } from "react";
import { paletteEvent } from "./ThemeRuntime";

export function ViewportTheme() {
  const [color, setColor] = useState("");

  useEffect(() => {
    const update = () => {
      const style = getComputedStyle(document.documentElement);
      const override = style.getPropertyValue("--sb-chrome").trim();
      setColor(/^#[0-9a-f]{6}$/i.test(override) ? override : style.backgroundColor);
    };
    update();
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    system.addEventListener("change", update);
    window.addEventListener(paletteEvent, update);
    return () => {
      system.removeEventListener("change", update);
      window.removeEventListener(paletteEvent, update);
    };
  }, []);

  return color ? <meta name="theme-color" content={color} /> : null;
}
