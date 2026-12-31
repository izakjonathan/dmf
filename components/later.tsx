"use client";

import { useEffect, useState, type ComponentType } from "react";

const waiting: (() => Promise<unknown>)[] = [];

/** What stands in for a part that could not be fetched, for example after losing the connection. */
const Missed = () => <p className="workspace-refresh-note" role="alert">This part of Stagebook couldn’t load.
  <button type="button" className="action-quiet" onClick={() => location.reload()}>Try again</button></p>;

/**
 * A part of the desk that is left out of the first download. `fetchTheRest` gets it as soon as the first page is up,
 * so opening it later does not wait. Once it is there it shows at once, like any other component.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | undefined;
  let pending: Promise<ComponentType<P>> | undefined;
  const get = () => pending ??= load().then((part) => ready = part, () => { pending = undefined; return Missed as ComponentType<P>; });
  waiting.push(get);
  function Later(props: P) {
    const [Part, setPart] = useState<ComponentType<P> | undefined>(() => ready);
    useEffect(() => {
      if (Part) return;
      let gone = false;
      void get().then((part) => { if (!gone) setPart(() => part); });
      return () => { gone = true; };
    }, [Part]);
    return Part ? <Part {...props} /> : null;
  }
  return Object.assign(Later, { get });
}

/** Fetches everything that was left out, when the browser has nothing better to do. */
export function fetchTheRest() {
  const all = () => { for (const get of waiting) void get(); };
  if ("requestIdleCallback" in window) {
    const id = requestIdleCallback(all, { timeout: 2500 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(all, 600);
  return () => clearTimeout(id);
}
