"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { WorkspaceIcon } from "./WorkspaceChrome";
import { leaveDialog, openDialog } from "./openDialog";

export const bookingToolLabels = {
  details: "Booking details",
  changes: "Change or cancel booking",
  correction: "Change fee or musicians",
  email: "Email status",
};

export type BookingTool = keyof typeof bookingToolLabels;

export function BookingToolDialog({ tool, act, busy, onClose, children }: {
  tool: BookingTool;
  act: string;
  busy: boolean;
  onClose: (pointer: boolean) => void;
  children: ReactNode;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) openDialog(element);
    heading.current?.focus({ preventScroll: true });
    return () => { if (element.open) element.close(); };
  }, []);
  return (
    <dialog ref={dialog} className="dialog show-dialog booking-tool-dialog" aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) leaveDialog(dialog.current, () => onClose(false));
      }}>
      <div className="dialog-inner">
        <button type="button" className="action-icon close" aria-label="Close pop-up" disabled={busy} onClick={(event) => { const pointer = event.detail > 0; leaveDialog(dialog.current, () => onClose(pointer)); }}>
          <WorkspaceIcon name="close" />
        </button>
        <header className="show-dialog-heading">
          <h2 id={headingId} ref={heading} tabIndex={-1}>{bookingToolLabels[tool]}</h2>
          <p>{act}</p>
        </header>
        <div className="booking-tool-content">{children}</div>
      </div>
    </dialog>
  );
}
