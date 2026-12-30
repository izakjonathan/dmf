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
    (!booking.sourceError && !booking.performance ? "Waiting for the band" : undefined) ||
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
