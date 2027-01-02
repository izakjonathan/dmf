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

/** Every fee that can be paid now. The title of Payments and its number in the menu both count these. */
export const readyFees = <T extends { cancelled?: boolean; retentionArchived?: boolean; dueOn: string; members: readonly { status: string }[] }>(bookings: readonly T[]) =>
  bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived)
    .flatMap((booking) => booking.members.filter((member) => member.status === "Ready to pay").map(() => booking));

/** Each act with fees that can be paid now, and only those fees. */
export const readyActs = (bookings: readonly { id: string; cancelled?: boolean; retentionArchived?: boolean; members: readonly { id: string; status: string }[] }[]) =>
  bookings.filter((booking) => !booking.cancelled && !booking.retentionArchived)
    .map(({ id, members }) => ({ id, members: members.filter((member) => member.status === "Ready to pay") }))
    .filter(({ members }) => members.length > 0);

/** Counts shown next to the sidebar items. Calendar counts tonight’s acts, shown on the first page, that have started and where nobody has said who played yet. Payments counts musicians, one for each fee. Only non-zero counts are returned. */
export function navCounts(bookings: Parameters<typeof controlCenter>[0], day: string, now: VenueClock = calendarClock()): NavCounts {
  const { nextActions, today } = controlCenter(bookings, day);
  const late = (items: QueueItem[]) => items.some((item) => queueUrgency(item, day) === 0);
  const inArea = (area: QueueArea) => nextActions.filter((item) => queueArea(item) === area);
  const entries: [keyof NavCounts, QueueItem[] | number][] = [
    ["Bookings", nextActions],
    ["Calendar", today.filter((booking) => !booking.confirmedAt && performanceStarted(booking, now)).length],
    ["Contracts", inArea("Contracts")],
  ];
  const result: NavCounts = {};
  for (const [key, value] of entries) {
    const count = typeof value === "number" ? value : value.length;
    if (count > 0) result[key] = { count, tone: typeof value !== "number" && late(value) ? "late" : "normal" };
  }
  const fees = readyFees(bookings);
  if (fees.length) result.Payments = { count: fees.length, tone: fees.some(({ dueOn }) => isIsoDate(dueOn) && dueOn < day) ? "late" : "normal" };
  return result;
}
