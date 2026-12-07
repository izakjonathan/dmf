"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { WorkspaceIcon } from "./WorkspaceChrome";

export const bookingToolLabels = {
  details: "Booking details",
  correction: "Correct terms or roster",
  email: "Email status",
};

export type BookingTool = keyof typeof bookingToolLabels;

export function BookingToolDialog({ tool, act, busy, onClose, children }: {
  tool: BookingTool;
  act: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => { if (element.open) element.close(); };
  }, []);
  return (
    <dialog ref={dialog} className="dialog show-dialog booking-tool-dialog" aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}>
      <div className="dialog-inner">
        <button type="button" className="action-icon close" aria-label="Close pop-up" disabled={busy} onClick={onClose}>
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
