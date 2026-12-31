"use client";

import { useRef, useState } from "react";
import { parseKroner } from "@/lib/amount";
import { request, type View } from "./BookingParts";
import { CalmDialog } from "./CalmBookings";
import { CalmNewBooking } from "./CalmNewBooking";

type Saved = Awaited<ReturnType<typeof request>>;

/** New booking slides up over the page it was opened from, and slides down to it again. */
export function NewBooking({ bookings, onSaved, onClose }: {
  bookings: View[];
  /** The booking is saved. The window is still open and closes right after. */
  onSaved: (id: string, result: Saved) => void;
  /** The window has left the screen. */
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  return <CalmDialog label="New booking" bare busy={busy} onClose={onClose}>
    <div ref={box} className="new-booking">
      <CalmNewBooking bookings={bookings} busy={busy} error={error} onSave={async (answers, tentative, id) => {
        if (saving.current) return false;
        saving.current = true;
        setBusy(true);
        setError("");
        try {
          const result = await request({ action: "createBooking", data: {
            act: answers.act, date: answers.date, start: answers.start, end: answers.end,
            contactName: answers.contactName, contactEmail: answers.contactEmail,
            contactPhone: answers.contactPhone.trim() || undefined,
            venueNotes: answers.venueNotes.trim() || undefined, booker: answers.booker,
            tentative, requestId: id,
            fee: parseKroner(answers.fee),
            ticketPrice: parseKroner(answers.ticketPrice || "0"),
          } });
          onSaved(id, result);
          // Once the window is no longer busy, it leaves the same way as when it is closed.
          setTimeout(() => box.current?.closest("dialog")?.dispatchEvent(new Event("cancel", { cancelable: true })), 60);
          return true;
        } catch (cause) {
          setError((cause as Error).message);
          return false;
        } finally {
          saving.current = false;
          setBusy(false);
        }
      }} />
    </div>
  </CalmDialog>;
}
