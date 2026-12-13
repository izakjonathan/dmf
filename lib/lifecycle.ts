export type StepState = "done" | "current" | "todo" | "off";
export type LifecycleInput = {
  date: string;
  cancelled?: boolean;
  workflow: { label: string; action?: string };
  members: { signed?: boolean; status: string }[];
};

/** Request → Contract → Show → Payment. The first unfinished step is "current". */
export function lifecycleSteps(booking: LifecycleInput, today: string) {
  const labels = ["Request", "Contract", "Show", "Payment"] as const;
  if (booking.cancelled) return labels.map((label) => ({ label, state: "off" as StepState }));
  const members = booking.members;
  const done = [
    true,
    members.length > 0 && members.every((member) => member.signed),
    /^\d{4}-\d{2}-\d{2}$/.test(booking.date) && booking.date < today,
    (booking.workflow.label === "Complete" && (booking.workflow.action ?? "none") === "none") ||
      (members.length > 0 && members.every((member) => member.status === "Paid" || member.status === "Cancelled")),
  ];
  const firstOpen = done.findIndex((value) => !value);
  return labels.map((label, index) => ({
    label,
    state: (done[index] ? "done" : index === firstOpen ? "current" : "todo") as StepState,
  }));
}
