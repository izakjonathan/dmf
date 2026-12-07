"use client";

import { useEffect } from "react";
import { paletteCss, paletteSchema, type Palette } from "@/lib/theme";

export const paletteEvent = "stagebook:palette";
const channelName = "stagebook-ui-studio-v2";
let epoch = 0;
let publishedLocallyAt = 0;

export function paletteChanged() {
  window.dispatchEvent(new Event(paletteEvent));
}

function installCss(css: string) {
  let style = document.getElementById("stagebook-palette-runtime");
  if (!style) {
    style = document.createElement("style");
    style.id = "stagebook-palette-runtime";
    document.head.append(style);
  }
  style.textContent = css;
  const initial = document.getElementById("stagebook-theme-css");
  if (initial instanceof HTMLLinkElement) initial.disabled = true;
  paletteChanged();
}

function installPalette(palette: Palette) {
  epoch++;
  publishedLocallyAt = Date.now();
  installCss(paletteCss(palette));
}

export function applyPublishedPalette(palette: Palette) {
  installPalette(palette);
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(channelName);
    channel.postMessage(palette);
    channel.close();
  }
}

export function ThemeRuntime() {
  useEffect(() => {
    let lastAttempt = 0;
    let pending = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (document.hidden || document.documentElement.hasAttribute("data-theme-preview") ||
          pending || Date.now() - publishedLocallyAt < 15_000 || Date.now() - lastAttempt < 12_000) return;
      lastAttempt = Date.now();
      pending = true;
      const version = epoch;
      try {
        const response = await fetch("/theme.css?v=2", { cache: "no-cache", signal: controller.signal });
        if (!response.ok || !response.headers.get("content-type")?.startsWith("text/css")) return;
        const css = await response.text();
        if (!controller.signal.aborted && version === epoch) installCss(css);
      } catch {
        // Keep the last known palette if temporarily offline.
      } finally {
        pending = false;
      }
    };
    const sync = () => { void refresh(); };
    const timer = window.setInterval(sync, 60_000);
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(channelName) : null;
    if (channel) channel.onmessage = (event) => {
      const incoming = paletteSchema.safeParse(event.data);
      if (incoming.success) installPalette(incoming.data);
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    const initial = document.getElementById("stagebook-theme-css");
    initial?.addEventListener("load", paletteChanged);
    paletteChanged();
    return () => {
      controller.abort();
      channel?.close();
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
      initial?.removeEventListener("load", paletteChanged);
    };
  }, []);
  return null;
}
