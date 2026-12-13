"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { rankCommands, type CommandItem } from "@/lib/command-search";

export default function CommandPalette({ open, items, onRun, onClose }: {
  open: boolean;
  items: readonly CommandItem[];
  onRun: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const opener = useRef<Element | null>(null);
  const listId = useId();
  const results = useMemo(() => rankCommands(items, query), [items, query]);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    setQuery("");
    setActive(0);
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    };
  }, [open]);
  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;
  const choose = (id: string) => { onClose(); onRun(id); };
  let lastGroup = "";
  return <div className="command-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="command-palette" role="dialog" aria-modal="true" aria-label="Command palette"
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); onClose(); }
        else if (event.key === "ArrowDown") { event.preventDefault(); setActive((n) => results.length ? (n + 1) % results.length : 0); }
        else if (event.key === "ArrowUp") { event.preventDefault(); setActive((n) => results.length ? (n - 1 + results.length) % results.length : 0); }
        else if (event.key === "Enter" && results[active]) { event.preventDefault(); choose(results[active].id); }
        else if (event.key === "Tab") { event.preventDefault(); input.current?.focus(); }
      }}>
      <input ref={input} className="command-input" type="text" role="combobox" aria-expanded="true"
        aria-controls={listId} aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
        aria-label="Search pages, bookings and musicians or run an action" placeholder="Search bookings, musicians, pages or actions…"
        autoComplete="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} />
      <ul ref={list} id={listId} className="command-list" role="listbox" aria-label="Results">
        {results.map((item, index) => {
          const heading = item.group !== lastGroup;
          lastGroup = item.group;
          return <li key={item.id} role="presentation">
            {heading && <p className="command-group" aria-hidden="true">{item.group}</p>}
            <div id={`${listId}-${index}`} role="option" aria-selected={index === active} className="command-item"
              onMouseMove={() => active !== index && setActive(index)} onClick={() => choose(item.id)}>
              <span>{item.label}</span>{item.hint && <small>{item.hint}</small>}
            </div>
          </li>;
        })}
        {!results.length && <li className="command-empty" role="presentation">No matches for “{query}”.</li>}
      </ul>
      <footer className="command-foot" aria-hidden="true"><span>↑↓ to move</span><span>↵ to open</span><span>esc to close</span></footer>
    </div>
  </div>;
}
