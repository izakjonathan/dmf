"use client";

import type { ReactNode } from "react";
import { CalmDialog } from "./CalmBookings";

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
  onClose: () => void;
  children: ReactNode;
}) {
  return <CalmDialog title narrow label={bookingToolLabels[tool]} about={act} busy={busy} onClose={onClose}>
    <div className="booking-tool-content">{children}</div>
  </CalmDialog>;
}
