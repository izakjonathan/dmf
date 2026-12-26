type StageFacts = {
  cancelled: boolean;
  /** Pencilled in and not confirmed yet: no email has gone to the band. */
  tentative?: boolean;
  /** The venue pressed "Send contracts" (or, for older bookings, contracts were released). */
  contractsSent?: boolean;
  /** Contracts the venue chose to send later. */
  contractsHeld?: number;
  sourceError?: string;
  mailIssue?: string;
  invited: boolean;
  registered: number;
  expected: number;
  scheduled: boolean;
  fee: number;
  issued: boolean;
  signed: number;
  signatureTarget: number;
  legacyApproval: boolean;
  companyFirst?: boolean;
  venueSigned: boolean;
  confirmed: boolean;
  canConfirm: boolean;
  paymentStates: string[];
};

export function deriveBookingStage(f: StageFacts) {
  if (f.cancelled) return { label: "Cancelled", action: "none" } as const;
  if (f.tentative)
    return {
      label: "Not confirmed",
      action: "book",
      reason: "Pencilled in. Confirm the booking to email the band.",
    } as const;
  if (f.sourceError)
    return {
      label: "Needs attention",
      action: "details",
      reason: f.sourceError,
    } as const;
  const complete =
    f.venueSigned &&
    f.confirmed &&
    f.paymentStates.length > 0 &&
    f.paymentStates.every((s) => s === "Paid" || s === "Exception resolved");
  // A booking is complete once the contracts are signed and the performance is
  // confirmed. Payment is tracked separately: it never holds a booking open.
  const contractsDone =
    f.venueSigned &&
    f.confirmed &&
    f.issued &&
    f.signatureTarget > 0 &&
    f.signed >= f.signatureTarget &&
    f.paymentStates.length > 0 &&
    f.paymentStates.every((s) =>
      ["Paid", "Exception resolved", "Ready to pay"].includes(s),
    );
  if (contractsDone && !f.mailIssue) {
    return complete
      ? ({ label: "Complete", action: "none", payment: "Paid" } as const)
      : ({ label: "Complete", action: "pay", payment: "Awaiting payment" } as const);
  }
  if (complete && !f.mailIssue)
    return { label: "Complete", action: "none", payment: "Paid" } as const;
  if (!f.scheduled || f.registered !== f.expected) {
    if (f.mailIssue)
      return {
        label: "Needs attention",
        action: "details",
        reason: f.mailIssue,
      } as const;
    return {
      label: f.invited ? "Waiting for registrations" : "Booked",
      action: "none",
    } as const;
  }
  if (!f.fee)
    return {
      label: "Needs attention",
      action: "details",
      reason: "Enter the agreed fee.",
    } as const;
  if (f.legacyApproval)
    return { label: "Needs your signature", action: "sign" } as const;
  // Venue signs first, then sends the contracts with one button.
  if (f.companyFirst && !f.contractsSent)
    return {
      label: "Ready to send contracts",
      action: "send",
      reason: "The venue has signed. Send the contracts to the musicians.",
    } as const;
  // Attendance and artist signatures are independent until countersigning.
  if (!f.confirmed && f.canConfirm) {
    const reason = !f.issued
      ? "Signing requests not yet issued"
      : f.signed < f.signatureTarget
        ? `Musician signatures pending (${f.signed}/${f.signatureTarget})`
        : undefined;
    return {
      label: "Ready to confirm",
      action: "confirm",
      reason,
      attendanceMailIssue: f.mailIssue,
    } as const;
  }
  // Some contracts were left for later. Recording attendance comes first: it sends them to everyone who played.
  if (f.companyFirst && f.contractsHeld && !f.confirmed)
    return {
      label: "Ready to send contracts",
      action: "send",
      reason: f.contractsHeld === 1 ? "One contract is not sent yet." : `${f.contractsHeld} contracts are not sent yet.`,
    } as const;
  if (!f.issued)
    return {
      label: "Needs attention",
      action: "issue",
      reason: "Signing requests need issuing.",
    } as const;
  if (f.companyFirst && f.paymentStates.includes("Ready to pay"))
    return { label: "Ready to pay", action: "pay" } as const;
  if (f.signed < f.signatureTarget) {
    if (f.mailIssue)
      return {
        label: "Needs attention",
        action: "details",
        reason: f.mailIssue,
      } as const;
    return { label: "Waiting for signatures", action: "none" } as const;
  }
  if (!f.confirmed)
    return {
      label: "Booked",
      action: "none",
      reason: "Attendance can be recorded once the show starts.",
    } as const;
  if (!f.venueSigned && f.signatureTarget > 0)
    return { label: "Needs your signature", action: "sign" } as const;
  if (f.paymentStates.includes("Ready to pay"))
    return { label: "Ready to pay", action: "pay" } as const;
  if (f.mailIssue)
    return {
      label: "Needs attention",
      action: "details",
      reason: f.mailIssue,
    } as const;
  if (complete) return { label: "Complete", action: "none" } as const;
  return {
    label: "Needs attention",
    action: "details",
    reason:
      f.paymentStates.find(
        (s) => !["Paid", "Exception resolved"].includes(s),
      ) || "Review the performance exception.",
  } as const;
}
