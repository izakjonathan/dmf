import { signatureCount } from "./contract-payment-view.ts";

export type StepState = "done" | "current" | "todo" | "missing" | "off";

type Member = { signed: boolean; status: string; amount: number; attendance?: string; exceptionResolution?: unknown };
type Booking = {
  tentative?: boolean;
  cancelled?: boolean;
  performance?: unknown;
  confirmedAt?: string;
  expectedMembers: number;
  fee: number;
  members: readonly Member[];
  workflow: { action: string; label: string };
};

export const stepNames = ["Request", "Contract", "Show", "Payment"] as const;

/** What can be paid now, together. */
export const readyToPay = ({ members }: { members: readonly { status: string; amount: number }[] }) =>
  members.reduce((sum, member) => member.status === "Ready to pay" ? sum + member.amount : sum, 0);

/** The step each next action belongs to, so that the steps and the button never point at different places. */
const actionStep: Record<string, number> = { book: 0, sign: 1, issue: 1, send: 1, confirm: 2, pay: 3 };

/** No fee is waiting for these: they did not play, or the venue has already settled it. */
const noFee = new Set(["Cancelled", "Artist absent", "Exception resolved"]);

/**
 * Where a booking is in its four steps. This is the only place that decides it. The step with the next action is
 * "current"; an earlier step that is still not done is "missing", such as a signature nobody gave before the show.
 */
export function bookingSteps(booking: Booking) {
  const { members } = booking;
  const { signed, needed } = signatureCount(booking);
  const due = booking.confirmedAt ? members.filter((member) => !noFee.has(member.status)) : members;
  const paidMembers = members.filter((member) => member.status === "Paid").length;
  const total = members.length ? due.reduce((sum, member) => sum + member.amount, 0) : booking.fee * booking.expectedMembers;
  const finished = booking.workflow.label === "Complete" && booking.workflow.action === "none";
  const done = [
    !booking.tentative && members.length >= booking.expectedMembers && members.length > 0 && Boolean(booking.performance),
    members.length > 0 && signed >= needed,
    Boolean(booking.confirmedAt),
    Boolean(booking.confirmedAt) && members.length > 0 && due.every((member) => member.status === "Paid"),
  ].map((value) => value || finished);
  const current = actionStep[booking.workflow.action] ?? done.findIndex((value) => !value);
  const states = done.map((value, index): StepState => booking.cancelled ? "off"
    : index === current ? "current" : value ? "done" : index < current ? "missing" : "todo");
  return { states, current: booking.cancelled ? -1 : current, signed, needed, paid: paidMembers, due: due.length, total };
}
