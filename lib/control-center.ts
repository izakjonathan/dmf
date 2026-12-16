import { showTimes } from "./calendar-view.ts";
import { isIsoDate } from "./civil-date.ts";
import { bookingQueueItems } from "./booking-workbench.ts";
import { bookingDestination } from "./workflow-copy.ts";
import type { WorkspaceView } from "./workspace-view.ts";

export function controlCenter(bookings: WorkspaceView["bookings"], day: string) {
  const active = bookings.filter((b) => !b.cancelled && !b.retentionArchived);
  const items = bookingQueueItems(active).map((item) =>
    item.attendance?.needsAttention && !item.booking.sourceError
      ? { ...item, cta: "Review attendance", title: item.attendance.title,
          href: bookingDestination(item.booking.id) + "#booking-details" }
      : { ...item, title: item.booking.workflow.label },
  );
  // Pencilled bookings are not shows yet: they stay out of tonight and the next show.
  const booked = active.filter((b) => !b.tentative);
  const today = booked.filter((b) => b.date === day);
  const next = booked.filter((b) => isIsoDate(b.date) && b.date >= day)
    .sort((a, b) => a.date.localeCompare(b.date) ||
      (showTimes(a)?.start || "99:99").localeCompare(showTimes(b)?.start || "99:99") ||
      a.act.localeCompare(b.act))[0];
  const nextActions = items.filter((i) => i.group !== "waiting");
  const priority = [...nextActions.filter((i) => i.group === "blockers"),
    ...nextActions.filter((i) => i.group === "venue")].slice(0, 3);
  return { today, next, nextActions, priority, waiting: items.length - nextActions.length };
}

export function paymentTotalsCsv(period: "year" | "month" | "week", totals: ReadonlyMap<string, number>) {
  const key = period === "week" ? /^\d{4}-W\d{2}$/ : period === "month" ? /^\d{4}-(0[1-9]|1[0-2])$/ : /^\d{4}$/;
  const rows = [...totals].filter(([label, amount]) => key.test(label) && Number.isSafeInteger(amount))
    .sort(([a],[b]) => b.localeCompare(a));
  return "\uFEFFPeriod;Net paid (DKK)\r\n" +
    rows.map(([label, amount]) => `"${label}";"${(amount / 100).toFixed(2).replace(".", ",")}"\r\n`).join("");
}
