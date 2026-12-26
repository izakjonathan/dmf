type Member = {
  id: string;
  amount: number;
  status: string;
  signed: boolean;
  signatureStatus: string;
  attendance?: string;
  exceptionResolution?: unknown;
};

type Booking = {
  members: readonly Member[];
  expectedMembers: number;
  fee: number;
  performance?: unknown;
  sourceError?: string;
  cancelled?: boolean;
  tentative?: boolean;
  retentionArchived?: boolean;
  confirmedAt?: string;
  companyFirst?: boolean;
  artistFirst?: boolean;
  approvedVersion?: number;
  version: number;
  workflow: { action: string; label: string; reason?: string };
};

const excluded = new Set([
  "Cancelled",
  "Artist absent",
  "Exception resolved",
  "Performance issue",
]);

export function excludedFromPayment(member: Pick<Member, "status">) {
  return excluded.has(member.status);
}

/**
 * How many signatures the contract needs. Before the show that is the whole lineup the band agreed to, so a musician who
 * has not registered yet counts as missing. Until the band sends its details, and once the show is recorded, only the
 * musicians on the booking count.
 */
export function signaturesNeeded(booking: Pick<Booking, "confirmedAt" | "expectedMembers" | "performance"> & { members: readonly unknown[] }) {
  return booking.confirmedAt || !booking.performance ? booking.members.length : Math.max(booking.members.length, booking.expectedMembers);
}

/** Signatures given and needed. Once the show is recorded, whoever did not play no longer has to sign. */
export function signatureCount(booking: Pick<Booking, "confirmedAt" | "expectedMembers" | "performance"> & {
  members: readonly { signed: boolean; attendance?: string; exceptionResolution?: unknown }[] }) {
  const members = booking.confirmedAt
    ? booking.members.filter((member) => member.attendance !== "absent" && !member.exceptionResolution) : booking.members;
  return { signed: members.filter((member) => member.signed).length, needed: signaturesNeeded({ ...booking, members }) };
}

export function readyToReviewContract(booking: Booking) {
  if (booking.cancelled || booking.retentionArchived) return false;
  if (booking.approvedVersion !== booking.version) return true;
  return booking.members.some(
    (member) =>
      !member.signed &&
      !member.exceptionResolution &&
      (!booking.confirmedAt ||
        !booking.artistFirst ||
        member.attendance === "played"),
  );
}

function bookingBlocker(booking: Booking): string | undefined {
  if (booking.sourceError) return "Booking needs attention";
  if (!booking.performance)
    return "Waiting for the band contact to confirm the schedule";
  if (booking.members.length < booking.expectedMembers)
    return "Waiting for musician registrations";
  return undefined;
}

const signatureBlockers = new Set([
  "Expired",
  "Revoked",
  "Email failed",
  "Send unconfirmed",
  "Email blocked",
]);

export function contractProgress(booking: Booking) {
  const relevant = booking.members.filter(
    (member) =>
      !member.exceptionResolution &&
      (!booking.confirmedAt ||
        !booking.artistFirst ||
        member.attendance === "played"),
  );
  const failed = relevant.find(
    (member) => !member.signed && signatureBlockers.has(member.signatureStatus),
  );
  const subtitle =
    (booking.tentative ? "Not confirmed" : undefined) ||
    (!booking.sourceError && !booking.performance ? "Waiting for the band contact" : undefined) ||
    bookingBlocker(booking) ||
    (booking.workflow.action === "sign" &&
    (booking.companyFirst || !booking.artistFirst)
      ? "Needs your signature"
      : undefined) ||
    (failed ? "A musician’s signing request needs attention" : undefined) ||
    (booking.workflow.action === "sign"
      ? "Needs your signature"
      : undefined) ||
    (booking.workflow.action === "issue"
      ? "Signing requests need to be issued"
      : undefined) ||
    (booking.workflow.action === "send"
      ? "Contracts ready to send"
      : undefined) ||
    (relevant.some((member) => !member.signed)
      ? "Waiting for musician signatures"
      : undefined) ||
    (!booking.confirmedAt
      ? "Ready for the show"
      : undefined) ||
    "Review the contract status";
  return { subtitle, attention: Boolean(booking.sourceError || failed) };
}

export function paymentProgress(
  booking: Booking,
  visible: readonly Member[],
  filter: string,
) {
  const blocker = bookingBlocker(booking);
  const eligible = visible.filter((member) => !excludedFromPayment(member));
  const blocked = eligible.find(
    (member) => !["Ready to pay", "Paid"].includes(member.status),
  );
  if (blocker && filter !== "Paid")
    return { subtitle: blocker, attention: true };
  if (
    eligible.length &&
    eligible.every((member) => member.status === "Paid") &&
    filter === "Paid"
  )
    return { subtitle: "Recorded as paid", attention: false };
  if (blocked) {
    const reasons = new Set(
      eligible
        .filter((member) => !["Ready to pay", "Paid"].includes(member.status))
        .map((member) => member.status),
    );
    return {
      subtitle: blocked.status + (reasons.size > 1 ? " · more below" : ""),
      attention: true,
    };
  }
  if (eligible.some((member) => member.status === "Ready to pay"))
    return { subtitle: "Ready to pay outside Stagebook", attention: false };
  if (eligible.length && eligible.every((member) => member.status === "Paid"))
    return { subtitle: "Recorded as paid", attention: false };
  if (booking.cancelled) return { subtitle: "Cancelled", attention: false };
  if (!booking.fee) return { subtitle: "Fee not confirmed", attention: true };
  if (booking.approvedVersion !== booking.version)
    return { subtitle: "Venue signature needed", attention: true };
  if (!booking.confirmedAt)
    return { subtitle: "Performance confirmation needed", attention: true };
  if (visible.some(excludedFromPayment))
    return { subtitle: "Check attendance exceptions", attention: true };
  return { subtitle: "No payment ready to record", attention: false };
}

const add = (members: readonly Member[]) =>
  members.reduce(
    (sum, member) =>
      sum +
      (Number.isSafeInteger(member.amount) && member.amount >= 0
        ? member.amount
        : 0),
    0,
  );

export function paymentSplit(booking: Booking) {
  const recorded = add(
    booking.members.filter((member) => member.status === "Paid"),
  );
  const ready = add(
    booking.members.filter((member) => member.status === "Ready to pay"),
  );
  const hasExcluded = booking.members.some(excludedFromPayment);
  const agreed =
    !booking.cancelled &&
    !booking.sourceError &&
    Boolean(booking.performance) &&
    booking.approvedVersion === booking.version &&
    Number.isSafeInteger(booking.fee) &&
    booking.fee > 0 &&
    booking.expectedMembers > 0 &&
    booking.expectedMembers === booking.members.length &&
    Number.isSafeInteger(booking.expectedMembers * booking.fee)
      ? booking.expectedMembers * booking.fee
      : null;
  const aligned =
    agreed !== null &&
    !hasExcluded &&
    booking.members.every((member) => member.amount === booking.fee);
  return {
    agreed,
    recorded,
    ready,
    notReady: aligned ? agreed - recorded - ready : null,
    note:
      agreed !== null && !aligned
        ? hasExcluded
          ? "The agreed lineup includes attendance exceptions. The difference is not an amount due."
          : "Individual amounts differ from the agreed lineup fee. Check them before treating the difference as due."
        : agreed === null
          ? "An agreed lineup total isn’t available for comparison."
          : undefined,
  };
}
