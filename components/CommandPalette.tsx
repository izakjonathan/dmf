"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { rankCommands, type CommandItem } from "@/lib/command-search";
import { enterArrow, WorkspaceIcon } from "./WorkspaceChrome";
import { openDialog } from "./openDialog";

export default function CommandPalette({ open, items, onRun, onClose }: {
  open: boolean;
  items: readonly CommandItem[];
  onRun: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const results = useMemo(() => rankCommands(items, query), [items, query]);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    setQuery("");
    setActive(0);
    openDialog(element);
    input.current?.focus();
    return () => { if (element.open) element.close(); };
  }, [open]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [active, query]);

  if (!open) return null;
  const dismiss = () => {
    dialog.current?.close();
    onClose();
  };
  const choose = (id: string) => { dismiss(); onRun(id); };
  let lastGroup = "";
  return <dialog ref={dialog} className="command-palette" aria-label="Workspace search"
    onCancel={(event) => { event.preventDefault(); dismiss(); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
    }}>
      <div className="command-header">
        <input ref={input} className="command-input" type="text" role="combobox" aria-expanded="true" aria-autocomplete="list"
          aria-controls={listId} aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
          aria-label="Search pages, bookings and musicians" placeholder="Search Stagebook"
          autoComplete="off" spellCheck={false} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || !results.length) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActive((n) => (n + step + results.length) % results.length);
            } else if (event.key === "Enter" && results[active]) {
              event.preventDefault();
              choose(results[active].id);
            }
          }} />
        <button type="button" className="calm-icon" aria-label="Close search" onClick={dismiss}>
          <WorkspaceIcon name="close" />
        </button>
      </div>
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
      </ul>
      {!results.length && <p className="command-empty" role="status">No matches for “{query}”.</p>}
      <footer className="command-foot" aria-hidden="true"><span>↑↓ to move</span><span>{enterArrow} to open</span><span>esc to close</span></footer>
  </dialog>;
}
