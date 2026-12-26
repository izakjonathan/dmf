import { isIsoDate } from "./civil-date.ts";
import { controlCenter } from "./control-center.ts";
import { calendarClock, performanceStarted, type VenueClock } from "./calendar-view.ts";

export const queueAreas = ["Intake", "Show day", "Contracts", "Finance"] as const;
export type QueueArea = (typeof queueAreas)[number];
export type QueueItem = ReturnType<typeof controlCenter>["nextActions"][number];

export function queueArea(item: QueueItem): QueueArea {
  if (item.attendance?.needsAttention || item.booking.workflow.action === "confirm") return "Show day";
  if (item.booking.workflow.action === "sign" || item.booking.workflow.action === "issue") return "Contracts";
  if (item.booking.workflow.action === "pay") return "Finance";
  return "Intake";
}

export function queueDueOn(item: QueueItem) {
  return item.booking.workflow.action === "pay" ? item.booking.dueOn : item.booking.date;
}

/** 0 = overdue, 1 = today, 2 = later, 3 = no usable date. */
export function queueUrgency(item: QueueItem, day: string) {
  const due = queueDueOn(item);
  return !isIsoDate(due) ? 3 : due < day ? 0 : due === day ? 1 : 2;
}

export type NavBadge = { count: number; tone: "normal" | "late" };
export type NavCounts = Partial<Record<"Bookings" | "Calendar" | "Contracts" | "Payments", NavBadge>>;

/** Counts shown next to the sidebar items. Calendar counts tonight’s acts that have started and where nobody has said who played yet. Only non-zero counts are returned. */
export function navCounts(bookings: Parameters<typeof controlCenter>[0], day: string, now: VenueClock = calendarClock()): NavCounts {
  const { nextActions, today } = controlCenter(bookings, day);
  const late = (items: QueueItem[]) => items.some((item) => queueUrgency(item, day) === 0);
  const inArea = (area: QueueArea) => nextActions.filter((item) => queueArea(item) === area);
  const entries: [keyof NavCounts, QueueItem[] | number][] = [
    ["Bookings", nextActions],
    ["Calendar", today.filter((booking) => !booking.confirmedAt && performanceStarted(booking, now)).length],
    ["Contracts", inArea("Contracts")],
    ["Payments", inArea("Finance")],
  ];
  const result: NavCounts = {};
  for (const [key, value] of entries) {
    const count = typeof value === "number" ? value : value.length;
    if (count > 0) result[key] = { count, tone: typeof value !== "number" && late(value) ? "late" : "normal" };
  }
  return result;
}
