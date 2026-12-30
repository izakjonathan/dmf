import { venueConditionsVersion, venueTemplate } from "./contract-conditions.ts";
import { z } from "zod";
import type { PrivacyAcknowledgement } from "./privacy.ts";
import { deriveBookingStage } from "./booking-stage.ts";
import { performanceStarted, showTimes, type VenueClock } from "./calendar-view.ts";
import { copenhagenDateTime } from "./civil-date.ts";
import {
  artistPerformanceSchema,
  contractPerformance,
  date,
  longDate,
  money,
  paymentRecord,
  hasOtherPaymentPath,
  today,
  venueSchema,
  type ArtistPerformance,
  type Invite,
  type Musician,
  type Workspace,
  issueVouchers,
} from "./model.ts";

export type BookingMember = {
  id: string;
  musicianId: string;
  email: string;
  name: string;
  privacyAcknowledgement?: PrivacyAcknowledgement;
  sensitiveRef?: string;
  contractId?: string;
  paymentType?: "Cash" | "Bank transfer" | "Mobilepay";
  performer?: Invite["performer"];
  payout?: Partial<
    Pick<
      Musician,
      | "cpr"
      | "registration"
      | "account"
      | "iban"
      | "phone"
      | "payee"
      | "cvr"
      | "mobilePayNumber"
    >
  >;
  attendance?: "played" | "absent" | "issue";
  paymentId?: string;
  exceptionResolution?: { reason: string; by: string; at: string };
};
export type Booking = {
  id: string;
  linkKeyVersion?: 2;
  guestLinkVersion?: number;
  venueFeeAgreed?: boolean;
  date: string;
  act: string;
  contactEmail: string;
  contactName?: string;
  contactPhone?: string;
  contactPrivacyAcknowledgement?: PrivacyAcknowledgement;
  artistFirst?: boolean;
  companyFirst?: boolean;
  /** Pencilled in: shown on the calendar as a possible booking, with no email to the band until it is confirmed. */
  tentative?: boolean;
  /** When the venue confirmed a pencilled booking and the band was invited. */
  bookedAt?: string;
  bookedBy?: string;
  /** The booking version whose contracts the venue sent to the musicians, after signing. */
  contractsSentVersion?: number;
  contractsSentAt?: string;
  contractsSentBy?: string;
  /** Musicians the venue left out when it sent the contracts. They get theirs later, or when attendance shows they played. */
  contractsHeld?: string[];
  retentionArchived?: boolean;
  contractsVersion?: number;
  promotion?: { bio: string; photoUrl: string; website: string };
  /** The uploaded picture, see lib/band-photo.ts. Without it the booking shows its gradient. */
  photo?: string;
  /** The part of the picture that must stay in view, in percent from the left and the top. */
  photoFocus?: { x: number; y: number };
  expectedMembers: number;
  /** Start and end entered by the venue when the booking is created. */
  slot?: { start: string; end: string };
  /** Practical notes from the venue shown to the band on the booking page. */
  venueNotes?: string;
  fee: number;
  paymentType: "Cash" | "Bank transfer" | "Mobilepay";
  dueOn: string;
  cancelled?: boolean;
  version: number;
  approvedVersion?: number;
  approvedBy?: string;
  approvedAt?: string;
  performance?: ArtistPerformance;
  members: BookingMember[];
  confirmedAt?: string;
  confirmedBy?: string;
  attendanceNote?: string;
  correction?: { reason: string; at: string };
  changes?: {
    kind: "amendment" | "cancellation";
    at: string;
    by: string;
    reason: string;
    previousDate: string;
    date: string;
    fields: string[];
  }[];
  inviteSentAt?: string;
  reminderAt?: string;
  sourceError?: string;
  sourceVersion?: number;
  sourceSignature?: string;
  operations?: {
    ticketsSold?: number;
    ticketPrice?: unknown;
    entranceIncome?: unknown;
    guestCount?: unknown;
    booker?: unknown;
    infoSent?: unknown;
    prReceived?: unknown;
    facebook?: unknown;
    website?: unknown;
    winterJazz?: unknown;
    instagram?: unknown;
  };
};
export type BookingMail = {
  id: string;
  bookingId: string;
  memberId?: string;
  sourceVersion?: number;
  to: string;
  subject: string;
  body: string;
  kind:
    | "invitation"
    | "verification"
    | "contract"
    | "reminder"
    | "approval"
    | "amendment"
    | "cancellation"
    | "receipt"
    | "tariff"
    | "bank";
  status: "pending" | "sent" | "failed" | "uncertain" | "superseded";
  createdAt: string;
  sentAt?: string;
  retryAt?: string;
  deferredAttempts?: number;
  error?: string;
};
export type BookingVerification = {
  id: string;
  bookingId: string;
  email: string;
  /** A link that only lets one musician add a bank account. Without it the link opens registration. */
  purpose?: "bank";
  memberId?: string;
  hash: string;
  expiresAt: string;
  usedAt?: string;
};
export function activeBooking(state: Workspace, id: string) {
  const booking = state.bookings?.find((item) => item.id === id);
  if (!booking || booking.cancelled || booking.retentionArchived)
    throw Error("This booking is unavailable or cancelled.");
  return booking;
}
/** The agreed show times: the band's schedule once submitted, otherwise the venue's slot. */
export function bookingSlot(booking: Pick<Booking, "slot" | "performance">) {
  const source = booking.slot ?? booking.performance;
  return source ? { start: source.start, end: source.end } : undefined;
}

export function bookingGuestId(booking: Pick<Booking, "id" | "guestLinkVersion">) {
  return booking.guestLinkVersion ? `guest:${booking.id}:${booking.guestLinkVersion}` : booking.id;
}
export function contactBookingId(
  booking: Pick<Booking, "id" | "sourceVersion">,
) {
  return "contact:" + booking.id + ":" + (booking.sourceVersion || 1);
}
// These dates are Copenhagen business days (today()). UTC arithmetic only
// advances a date label, so DST does not shorten or extend the grace period.
export function bookingRegistrationExpired(
  booking: Pick<Booking, "date" | "performance" | "expectedMembers" | "members">,
  now = today(),
) {
  if (!date.safeParse(booking.date).success) return true;
  if (now <= booking.date) return false;
  // Until the schedule is entered, the default count doesn't establish a complete lineup.
  if (booking.performance && booking.expectedMembers > 0 && booking.members.length === booking.expectedMembers)
    return true;
  const cutoff = new Date(booking.date + "T12:00:00Z");
  cutoff.setUTCDate(cutoff.getUTCDate() + 7);
  return now >= cutoff.toISOString().slice(0, 10);
}

export function registrationMail(mail: Pick<BookingMail, "kind" | "memberId">) {
  return mail.kind === "invitation" || mail.kind === "verification" ||
    (mail.kind === "reminder" && !mail.memberId);
}
export function signingDeadline(performanceDate: string, deferred = false) {
  if (performanceDate > today() && !deferred) return performanceDate;
  const next = new Date([performanceDate, today()].sort().at(-1) + "T12:00:00Z");
  next.setUTCDate(next.getUTCDate() + 7);
  return next.toISOString().slice(0, 10);
}
export function pendingReason(
  state: Workspace,
  booking: Booking,
  member: BookingMember,
) {
  if (
    (state.payments || []).some(
      (p) => p.id === member.paymentId && !p.voidReason,
    )
  )
    return "Paid";
  if (booking.cancelled) return "Cancelled";
  if (booking.tentative) return "Booking not confirmed";
  if (booking.sourceError) return "Booking needs attention";
  if (member.exceptionResolution) return "Exception resolved";
  if (booking.confirmedAt && member.attendance === "absent")
    return "Artist absent";
  if (booking.companyFirst) {
    if (booking.approvedVersion !== booking.version) {
      // The venue can only sign once the band has filled in its part.
      if (!booking.performance) return "Waiting for the band’s details";
      if (booking.members.length < booking.expectedMembers) return "Waiting for registrations";
      return "Needs your signature";
    }
    if (!booking.confirmedAt) return "Performance confirmation needed";
    if (member.attendance !== "played") return "Performance issue";
  }
  if (booking.artistFirst && booking.contractsVersion !== booking.version)
    return "Registration or contract details needed";
  if (!booking.artistFirst && booking.approvedVersion !== booking.version)
    return "Needs your signature";
  const contract = state.contracts?.find(
    (item) =>
      item.id === member.contractId && item.bookingVersion === booking.version,
  );
  if (!contract) return booking.companyFirst ? "Awaiting signature" : "Artist signature needed";
  if (!booking.confirmedAt) return "Performance confirmation needed";
  if (!member.attendance) return "Attendance not recorded";
  if (member.attendance !== "played") return "Performance issue";
  if (!contract.offer.organizerSignedAt) return "Needs your signature";
  if (
    hasOtherPaymentPath(
      state,
      {
        musicianId: member.musicianId,
        performedOn: booking.date,
        band: booking.act,
      },
      false,
    )
  )
    return "Manual payment needs reconciliation";
  return "Ready to pay";
}
export const approvalSchema = z.object({
  signer: z.string().trim().min(2).max(300),
  accepted: z.literal(true),
  fee: z.number().int().positive().max(100000000),
  dueOn: date,
  returnBy: date.optional(),
});
export function approveBooking(
  state: Workspace,
  id: string,
  input: unknown,
  signing: (id: string) => { hash: string; url: string },
) {
  const booking = activeBooking(state, id);
  if (booking.artistFirst && !booking.companyFirst)
    throw new Error(
      "Musicians sign first. Use the venue countersign review after the show.",
    );
  const value = approvalSchema.parse(input);
  return issueBookingContracts(state, booking, value, signing, value.signer);
}

export function issueBookingContracts(
  state: Workspace,
  booking: Booking,
  input: { fee: number; dueOn: string; returnBy?: string },
  signing: (id: string) => { hash: string; url: string },
  organizerSigner = "",
) {

  const { id } = booking;
  if (booking.companyFirst && !organizerSigner)
    throw Error("The company must sign before contracts are released.");
  if (booking.members.some((m) => m.paymentId))
    throw Error("A paid booking cannot be approved again.");
  if (booking.approvedVersion === booking.version)
    throw Error("This version is already approved.");
  if (booking.contractsVersion === booking.version)
    throw Error("Contracts were already issued for this version.");
  if (booking.sourceError) throw Error(booking.sourceError);
  if (
    !booking.expectedMembers ||
    booking.members.length !== booking.expectedMembers
  )
    throw Error("Every expected musician must register before approval.");
  const performance = artistPerformanceSchema.parse(booking.performance);
  const inputValues = z
    .object({
      fee: approvalSchema.shape.fee,
      dueOn: date,
      returnBy: date.optional(),
    })
    .parse(input);
  const returnBy = inputValues.returnBy || signingDeadline(booking.date, booking.companyFirst);
  if (returnBy < today())
    throw Error("Choose a signing deadline of today or later.");
  const organizer = venueSchema.parse(state.venue);
  const at = new Date().toISOString();
  for (const old of state.invites)
    if (old.bookingId === id && !old.signedAt) old.revoked = true;
  const invites: Invite[] = [];
  for (const member of booking.members) {
    const musician = state.musicians.find((m) => m.id === member.musicianId);
    if (!musician) throw Error("A musician profile is missing.");
    const inviteId = crypto.randomUUID();
    const credentials = signing(inviteId);
    const { name, address, phone, band, cvr, payee } = musician;
    const invite: Invite = {
      id: inviteId,
      hash: credentials.hash,
      musicianId: musician.id,
      bookingId: id,
      bookingVersion: booking.version,
      memberId: member.id,
      expiresAt: returnBy + "T23:59:59.999Z",
      performer: member.performer || {
        name,
        email: member.email,
        address,
        phone,
        band,
        cvr,
        payee,
      },
      offer: {
        ...contractPerformance(performance),
        specialTerms: "",
        artistPerformance: false,
        organizer: {
          name: organizer.name,
          legalName: organizer.legalName,
          address: organizer.address,
          cvr: organizer.cvr,
          email: organizer.email,
          phone: organizer.phone,
        },
        performanceDate: booking.date,
        bookingAct: booking.act,
        bookedMusicians: booking.expectedMembers,
        fee: inputValues.fee,
        paymentType: "Bank transfer",
        payOn: inputValues.dueOn,
        performerEmail: member.email,
        returnBy,
        organizerSigner,
        organizerSignedAt: organizerSigner ? at : undefined,
        template: venueTemplate,
        conditionsVersion: venueConditionsVersion,
      },
    };
    member.contractId = inviteId;
    if (!booking.companyFirst) queueContractRequest(state, booking, invite, credentials.url);
    invites.push(invite);
  }
  state.invites.push(...invites);
  Object.assign(booking, {
    fee: inputValues.fee,
    dueOn: inputValues.dueOn,
    contractsVersion: booking.version,
    ...(organizerSigner && {
      approvedVersion: booking.version,
      approvedBy: organizerSigner,
      approvedAt: at,
    }),
  });
  if (booking.companyFirst) releaseCompanyContracts(state, booking, signing);
  return booking;
}

function queueContractRequest(state: Workspace, booking: Booking, invite: Invite, url: string) {
  const offer = invite.offer!;
  const id = "contract:" + invite.id;
  const mail = (state.bookingMail ??= []);
  if (mail.some((item) => item.id === id)) return;
  mail.push({
    id,
    bookingId: booking.id,
    memberId: invite.memberId,
    to: offer.performerEmail,
    subject: "Contract to sign · " + booking.act + " · " + longDate(booking.date),
    body: "Please review and sign your contract for " + offer.organizer.name +
      ".\n\n" + booking.act + " · " + longDate(booking.date) + " · " + offer.start + "–" + offer.end +
      "\nFee: " + money(offer.fee) + "\nPayment due: " + longDate(offer.payOn) +
      "\n\n" + url + "\n\nSigning deadline: " + longDate(offer.returnBy),
    kind: "contract",
    status: "pending",
    createdAt: new Date().toISOString(),
  });
}

/** The contracts of this version went out, but this musician's was left for later. */
function contractHeld(booking: Booking, memberId: string | undefined) {
  return !booking.confirmedAt && booking.contractsSentVersion === booking.version &&
    booking.contractsHeld?.includes(memberId ?? "") === true;
}

export function bookingSigningEligible(booking: Booking, memberId: string | undefined) {
  // Venue signs, then sends the contracts; musicians can sign before the show.
  // Older bookings were released when attendance was confirmed, so that still counts as sent.
  // Once attendance is recorded, only musicians who played can sign.
  return !booking.companyFirst || (
    booking.approvedVersion === booking.version &&
    (booking.contractsSentVersion === booking.version || Boolean(booking.confirmedAt)) &&
    !contractHeld(booking, memberId) &&
    booking.members.some((member) => member.id === memberId && !member.exceptionResolution &&
      (!booking.confirmedAt || member.attendance === "played"))
  );
}

export function releaseCompanyContracts(
  state: Workspace,
  booking: Booking,
  signing: (id: string) => { hash: string; url: string },
) {
  // Contracts go out only after the venue signs and presses "Send contracts".
  if (!booking.companyFirst || booking.contractsSentVersion !== booking.version || booking.approvedVersion !== booking.version) return;
  for (const member of booking.members) {
    if (!bookingSigningEligible(booking, member.id)) continue;
    const invite = state.invites.find((i) => i.id === member.contractId && i.bookingVersion === booking.version);
    if (!invite?.offer?.organizerSignedAt || invite.revoked || invite.signedAt || invite.offer.returnBy < today()) continue;
    queueContractRequest(state, booking, invite, signing(invite.id).url);
  }
}

/** The venue has signed: email the picked musicians their contract, or everyone still waiting for one. */
export function sendBookingContracts(
  state: Workspace,
  id: string,
  by: string,
  signing: (id: string) => { hash: string; url: string },
  memberIds?: string[],
) {
  const booking = activeBooking(state, id);
  if (booking.tentative) throw Error("Confirm the booking before sending contracts.");
  if (booking.sourceError) throw Error(booking.sourceError);
  if (!booking.companyFirst) throw Error("This booking sends contracts when they are issued.");
  if (booking.approvedVersion !== booking.version) throw Error("Sign the contract as the venue before sending it to the band.");
  const again = booking.contractsSentVersion === booking.version;
  if (again && !booking.members.some((member) => contractHeld(booking, member.id)))
    throw Error("The contracts for this version were already sent.");
  const current = booking.members.filter((member) => (!again || contractHeld(booking, member.id)) && state.invites.some((invite) =>
    invite.id === member.contractId && invite.bookingVersion === booking.version && !invite.revoked && !invite.signedAt &&
    invite.offer && invite.offer.returnBy >= today()));
  if (!current.length) throw Error("No contract is waiting to be sent. Check the signing deadline, or reissue the contracts.");
  if (memberIds && (!memberIds.length || memberIds.some((memberId) => !current.some((member) => member.id === memberId))))
    throw Error("The lineup changed, or a contract was already sent. Refresh, then pick who gets a contract.");
  const held = memberIds ? current.filter((member) => !memberIds.includes(member.id)).map((member) => member.id) : [];
  Object.assign(booking, { contractsSentVersion: booking.version, contractsSentAt: new Date().toISOString(), contractsSentBy: by });
  if (held.length) booking.contractsHeld = held; else delete booking.contractsHeld;
  releaseCompanyContracts(state, booking, signing);
  return booking;
}

/** The first email to the band contact: their private link and the link to share with the musicians. */
export function queueBookingInvitation(state: Workspace, booking: Booking, bookingUrl: (id: string) => string) {
  const id = "invitation:" + booking.id + ":" + (booking.sourceVersion ?? 1);
  const mail = (state.bookingMail ??= []);
  if (mail.some((item) => item.id === id)) return;
  mail.push({
    id, bookingId: booking.id, sourceVersion: booking.sourceVersion ?? 1,
    to: booking.contactEmail, kind: "invitation", status: "pending", createdAt: new Date().toISOString(),
    subject: "Complete your booking for " + booking.act,
    body: "Add the show details using your private contact link:\n" + bookingUrl(contactBookingId(booking)) +
      "\n\nShare this booking link with the musicians:\n" + bookingUrl(bookingGuestId(booking)),
  });
}

export const confirmTentativeSchema = z.object({ by: z.string().trim().min(1).max(300) });

/** Confirm a pencilled booking with one click: the band is invited and the normal workflow starts. */
export function confirmTentativeBooking(state: Workspace, id: string, input: unknown, bookingUrl: (id: string) => string) {
  const booking = activeBooking(state, id);
  if (!booking.tentative) throw Error("This booking is already confirmed.");
  if (booking.sourceError) throw Error(booking.sourceError);
  if (booking.date < today()) throw Error("Change the date to today or later before confirming this booking.");
  const { by } = confirmTentativeSchema.parse(input);
  delete booking.tentative;
  Object.assign(booking, { bookedAt: new Date().toISOString(), bookedBy: by });
  queueBookingInvitation(state, booking, bookingUrl);
  return booking;
}

export function reissueBookingContract(
  state: Workspace,
  bookingId: string,
  memberId: string,
  returnBy: string,
  signing: (id: string) => { hash: string; url: string },
) {
  const booking = activeBooking(state, bookingId);
  if (booking.sourceError || !bookingRegistrationClosed(booking))
    throw Error("Approve the current booking before reissuing a contract.");
  const member = booking.members.find((m) => m.id === memberId);
  const previous = state.invites.find(
    (i) => i.id === member?.contractId && i.bookingVersion === booking.version,
  );
  if (!member || !previous?.offer || previous.signedAt || member.paymentId ||
      !bookingSigningEligible(booking, member.id))
    throw Error("Only unsigned contracts can be reissued.");
  if (date.parse(returnBy) < today())
    throw Error("Choose a signing deadline of today or later.");
  const id = crypto.randomUUID();
  const credentials = signing(id);
  const at = new Date().toISOString();
  previous.revoked = true;
  state.invites.push({
    ...previous,
    id,
    hash: credentials.hash,
    revoked: false,
    expiresAt: returnBy + "T23:59:59.999Z",
    emailSentAt: undefined,
    offer: {
      ...previous.offer,
      returnBy,
      template: venueTemplate,
      conditionsVersion: venueConditionsVersion,
    },
  });
  member.contractId = id;
  state.bookingMail ??= [];
  for (const mail of state.bookingMail) {
    if (
      mail.bookingId === booking.id &&
      mail.memberId === member.id &&
      (mail.kind === "contract" || mail.kind === "reminder")
    )
      mail.status = "superseded";
  }
  state.bookingMail.push({
    id: "contract:" + id,
    bookingId,
    memberId,
    to: member.email,
    subject: "Updated signing link · " + booking.act,
    body:
      "Please review and sign your agreement by " +
      returnBy +
      ".\n\n" +
      credentials.url,
    kind: "contract",
    status: "pending",
    createdAt: at,
  });
}
export function reopenBooking(state: Workspace, id: string, input: unknown) {
  const booking = activeBooking(state, id);
  if (booking.members.some((member) => member.paymentId))
    throw Error(
      "This booking already has a recorded payment. Reconcile payments before changing the agreement.",
    );
  const { memberId, reason } = z
    .object({
      memberId: z.guid().optional(),
      reason: z.string().trim().min(5).max(500),
    })
    .parse(input);
  if (memberId && !booking.members.some((member) => member.id === memberId))
    throw Error("The roster changed. Refresh before editing it.");
  if (memberId)
    booking.members = booking.members.filter(
      (member) => member.id !== memberId,
    );
  booking.version++;
  booking.contractsVersion = undefined;
  booking.approvedVersion = undefined;
  booking.approvedAt = undefined;
  booking.approvedBy = undefined;
  booking.correction = { reason, at: new Date().toISOString() };
  for (const member of booking.members) {
    member.contractId = undefined;
    member.exceptionResolution = undefined;
  }
  for (const invite of state.invites)
    if (invite.bookingId === id && !invite.signedAt) invite.revoked = true;
  for (const mail of state.bookingMail || [])
    if (
      mail.bookingId === id &&
      (mail.kind === "contract" ||
        (mail.kind === "reminder" && mail.memberId)) &&
      mail.status !== "sent"
    )
      mail.status = "superseded";
}
type DateAttendanceAct = Pick<Booking,
  "date" | "cancelled" | "tentative" | "retentionArchived" | "confirmedAt" | "sourceError" |
  "expectedMembers" | "artistFirst" | "companyFirst" | "approvedVersion" | "version"
> & Parameters<typeof showTimes>[0] & {
  members: readonly Pick<BookingMember, "paymentId" | "exceptionResolution">[];
};

export function dateAttendancePlan<T extends DateAttendanceAct>(bookings: readonly T[], day: string, now: VenueClock) {
  const active = bookings.filter((booking) => booking.date === day && !booking.cancelled && !booking.tentative && !booking.retentionArchived);
  const acts = active.filter((booking) => !booking.confirmedAt);
  const available = Boolean(day && day <= now.date && active.length > 1 && acts.length > 0 &&
    acts.every((booking) => performanceStarted(booking, now) && !booking.sourceError && booking.expectedMembers > 0 &&
      booking.members.length === booking.expectedMembers &&
      !booking.members.some((member) => member.paymentId || member.exceptionResolution) &&
      !(booking.artistFirst && !booking.companyFirst && booking.approvedVersion === booking.version)));
  return { acts, available };
}

export const attendanceSchema = z.object({
  by: z.string().trim().min(2).max(300),
  note: z.string().trim().max(2000).default(""),
  members: z.array(
    z.object({
      id: z.guid(),
      status: z.enum(["played", "absent", "issue"]),
    }),
  ),
});
export function confirmBooking(state: Workspace, id: string, input: unknown) {
  const booking = activeBooking(state, id);
  if (booking.date > today())
    throw Error("Confirm the performance on its date or afterwards.");
  if (!booking.confirmedAt && !performanceStarted(booking, copenhagenDateTime()))
    throw Error(`Attendance opens when the show starts, at ${showTimes(booking)?.start}.`);
  if (booking.sourceError) throw Error(booking.sourceError);
  const value = attendanceSchema.parse(input);
  const ids = new Set(value.members.map((m) => m.id));
  if (
    ids.size !== value.members.length ||
    ids.size !== booking.members.length ||
    !booking.members.every((m) => ids.has(m.id))
  )
    throw Error("The lineup changed. Refresh before confirming.");
  if (
    (value.members.some((m) => m.status !== "played") ||
      booking.members.length !== booking.expectedMembers) &&
    !value.note
  )
    throw Error(
      "Describe the exception or note who performed without registering.",
    );
  if (
    booking.members.some(
      (member) =>
        member.paymentId &&
        value.members.find((m) => m.id === member.id)?.status !==
          member.attendance,
    )
  )
    throw Error("Attendance for a paid musician cannot be changed.");
  if (
    booking.members.some(
      (member) =>
        (member.exceptionResolution ||
          (booking.artistFirst &&
            !booking.companyFirst && booking.approvedVersion === booking.version)) &&
        value.members.find((m) => m.id === member.id)?.status !==
          member.attendance,
    )
  )
    throw Error(
      "Attendance is locked after exception resolution or when a contract is fully signed.",
    );
  for (const member of booking.members)
    member.attendance = value.members.find((m) => m.id === member.id)!.status;
  booking.confirmedAt = new Date().toISOString();
  booking.confirmedBy = value.by;
  booking.attendanceNote = value.note;
}
export const paidSchema = z.object({
  members: z
    .array(
      z.object({ bookingId: z.guid(), memberId: z.guid() }),
    )
    .min(1)
    .max(100),
  paidOn: date,
  reference: z.string().trim().max(300).default(""),
  by: z.string().trim().min(2).max(300),
});
export function markBookingsPaid(state: Workspace, input: unknown) {
  const value = paidSchema.parse(input);
  if (value.paidOn > today())
    throw Error("The actual payment date cannot be in the future.");
  const seen = new Set<string>();
  const selected = value.members.map((item) => {
    const key = item.bookingId + ":" + item.memberId;
    if (seen.has(key)) throw Error("A musician was selected twice.");
    seen.add(key);
    const booking = activeBooking(state, item.bookingId);
    if (value.paidOn < booking.date)
      throw Error(
        "The payment date cannot be before the performance. Record deposits separately.",
      );
    const member = booking.members.find((m) => m.id === item.memberId);
    if (!member || pendingReason(state, booking, member) !== "Ready to pay")
      throw Error("A selected payment is no longer ready. Refresh the list.");
    const contract = state.contracts!.find((c) => c.id === member.contractId)!;
    const payment = paymentRecord(state, {
      id: crypto.randomUUID(),
      musicianId: member.musicianId,
      paidOn: value.paidOn,
      performedOn: booking.date,
      band: booking.act,
      amount: contract.offer.fee,
      // Payments are made by bank transfer only, whatever an older contract says.
      paymentType: "Bank transfer",
      kind: "Payment",
      reference: value.reference,
      notes: "Payment confirmed by " + value.by,
    });
    return { booking, member, payment };
  });
  issueVouchers(state, selected.map(({ payment }) => payment));
  for (const { booking, member, payment } of selected) {
    state.payments.push({
      ...payment,
      bookingId: booking.id,
      memberId: member.id,
    });
    member.paymentId = payment.id;
  }
}
export function isCurrentBookingMail(mail: BookingMail, booking: Booking) {
  return (
    mail.status !== "superseded" &&
    ((mail.kind !== "invitation" &&
      (mail.kind !== "reminder" || mail.memberId)) ||
      mail.to === booking.contactEmail) &&
    (!mail.sourceVersion ||
      mail.sourceVersion === (booking.sourceVersion || 1)) &&
    !/^(Booking changed\.|Signature no longer needed\.|Agreement is no longer awaiting signature\.)/.test(
      mail.error || "",
    )
  );
}

export function bookingContractStatus(state: Workspace, booking: Booking) {
  if (booking.cancelled) return "Cancelled";
  if (booking.tentative) return "Not confirmed";
  if (booking.sourceError) return "Booking needs attention";
  if (booking.companyFirst) {
    if (booking.approvedVersion !== booking.version)
      return booking.performance && booking.members.length === booking.expectedMembers && booking.fee
        ? "Ready for venue signature" : "Waiting for booking details";
    const sent = booking.contractsSentVersion === booking.version || Boolean(booking.confirmedAt);
    if (!sent) return "Venue signed · Ready to send contracts";
    const played = booking.confirmedAt
      ? booking.members.filter((member) => member.attendance === "played")
      : booking.members;
    const signed = played.filter((member) => state.contracts?.some((c) =>
      c.id === member.contractId && c.bookingVersion === booking.version)).length;
    return !played.length ? "Performance exception needs review" :
      signed === played.length
        ? booking.confirmedAt ? "All performing musicians signed" : "All musicians signed · Waiting for performance confirmation"
        : `Venue signed · ${signed}/${played.length} musicians signed`;
  }
  if (booking.artistFirst) {
    if (booking.approvedVersion === booking.version)
      return "All contracts signed";
    if (booking.contractsVersion !== booking.version) {
      if (
        !booking.performance ||
        booking.members.length !== booking.expectedMembers
      )
        return "Waiting for registrations";
      return booking.fee ? "Contracts need issuing" : "Fee needed";
    }
    const signed = booking.members.filter((member) =>
      state.contracts?.some(
        (contract) =>
          contract.id === member.contractId &&
          contract.bookingVersion === booking.version,
      ),
    ).length;
    if (signed < booking.expectedMembers)
      return `${signed}/${booking.expectedMembers} musicians signed`;
    return !booking.confirmedAt
      ? "Waiting for performance confirmation"
      : booking.members.some((member) => member.attendance !== "played")
        ? "Performance exception needs review"
        : "Ready for venue signature";
  }
  if (
    booking.approvedVersion !== booking.version &&
    booking.performance &&
    booking.members.length === booking.expectedMembers &&
    !booking.fee
  )
    return "Fee needed";
  if (booking.approvedVersion !== booking.version)
    return booking.performance &&
      booking.members.length === booking.expectedMembers
      ? "Ready for venue signature"
      : "Waiting for booking details";
  const signed = booking.members.filter((member) =>
    state.contracts?.some(
      (contract) =>
        contract.id === member.contractId &&
        contract.bookingVersion === booking.version,
    ),
  ).length;
  return signed === booking.expectedMembers
    ? "All contracts signed"
    : `Venue signed · ${signed}/${booking.expectedMembers} musicians signed`;
}

export function bookingOverview(state: Workspace) {
  const mailByBooking = new Map<string, BookingMail[]>();
  const mailById = new Map<string, BookingMail>();
  for (const mail of state.bookingMail || []) {
    if (!mailById.has(mail.id)) mailById.set(mail.id, mail);
    const list = mailByBooking.get(mail.bookingId);
    if (list) list.push(mail);
    else mailByBooking.set(mail.bookingId, [mail]);
  }
  const day = today();
  return (state.bookings || []).map((booking) => ({
    ...booking,
    contractStatus: bookingContractStatus(state, booking),
    workflow: bookingStage(state, booking),
    members: booking.members.map(
      ({
        payout: _payout,
        performer: _performer,
        sensitiveRef: _sensitiveRef,
        ...member
      }) => {
        const payment = state.payments.find(
          (p) => p.id === member.paymentId && !p.voidReason,
        );
        const contract = state.contracts?.find(
          (c) =>
            c.id === member.contractId && c.bookingVersion === booking.version,
        );
        const invite = state.invites.find(
          (i) =>
            i.id === member.contractId && i.bookingVersion === booking.version,
        );
        const mail = mailById.get("contract:" + invite?.id);
        const signatureStatus = contract
          ? "Signed"
          : booking.companyFirst && !bookingSigningEligible(booking, member.id)
            ? booking.approvedVersion !== booking.version
              ? "Awaiting venue signature"
              : (booking.contractsSentVersion !== booking.version && !booking.confirmedAt) || contractHeld(booking, member.id)
                ? "Ready to send"
                : "Signing request not released"
            : !invite
            ? booking.artistFirst
              ? "Awaiting contract"
              : "Awaiting venue signature"
            : invite.revoked
              ? "Revoked"
              : invite.offer && invite.offer.returnBy < day
                ? "Expired"
                : mail?.status === "failed"
                  ? "Email failed"
                  : mail?.status === "uncertain"
                    ? "Send unconfirmed"
                    : mail?.status === "sent"
                      ? "Awaiting artist signature"
                      : mail?.status === "pending" && mail.error
                        ? "Email blocked"
                        : "Email queued";
        return {
          ...member,
          status: pendingReason(state, booking, member),
          paymentType:
            payment?.paymentType ||
            contract?.offer.paymentType ||
            member.paymentType ||
            booking.paymentType,
          amount: payment?.amount ?? contract?.offer.fee ?? booking.fee,
          signed: Boolean(contract),
          signatureStatus,
          signingDeadline: invite?.offer?.returnBy,
        };
      },
    ),
    mail: (mailByBooking.get(booking.id) || [])
      .map((mail) => ({
        id: mail.id,
        to: mail.kind === "verification" ? "Musician" : mail.to,
        kind: mail.kind,
        registration: registrationMail(mail),
        status: isCurrentBookingMail(mail, booking)
          ? mail.status
          : "superseded",
        error: mail.error,
        sentAt: mail.sentAt,
      })),
  }));
}

export function bookingRegistrationClosed(booking: Booking) {
  return (
    booking.approvedVersion === booking.version ||
    booking.contractsVersion === booking.version
  );
}

export function bookingReceipt(
  state: Workspace,
  bookingId: string,
  contract: NonNullable<Workspace["contracts"]>[number],
  url: string,
) {
  const mail = (state.bookingMail ??= []);
  const id = "receipt:" + contract.id;
  if (mail.some((item) => item.id === id)) return;
  mail.push({
    id,
    bookingId,
    memberId: contract.memberId,
    to: contract.offer.performerEmail,
    kind: "receipt",
    status: "pending",
    subject: "Signed contract receipt · " + longDate(contract.offer.performanceDate),
    body:
      "Your agreement signed by you and the venue is available at the private link below. Keep it for your records. The link is valid for one year.\n\n" +
      url,
    createdAt: new Date().toISOString(),
  });
}

export function contractsForCountersign(state: Workspace, booking: Booking) {
  if (booking.sourceError) throw Error(booking.sourceError);
  if (!booking.confirmedAt || booking.date > today())
    throw Error("Confirm the performance before signing for the venue.");
  if (booking.contractsVersion !== booking.version)
    throw Error("Issue the current contracts first.");
  const played = booking.members.filter(
    (member) => member.attendance === "played",
  );
  const contracts = played.map((member) =>
    state.contracts?.find(
      (contract) =>
        contract.id === member.contractId &&
        contract.bookingVersion === booking.version,
    ),
  );
  if (
    booking.members.length !== booking.expectedMembers ||
    !contracts.length ||
    contracts.some((contract) => !contract)
  )
    throw Error(
      "Every musician who performed must sign before the venue can countersign.",
    );
  return contracts.filter((contract) => contract !== undefined);
}

export function countersignBooking(
  state: Workspace,
  booking: Booking,
  signer: string,
  url: (id: string) => string,
) {
  const contracts = contractsForCountersign(state, booking);
  if (booking.approvedVersion === booking.version) return;
  const at = new Date().toISOString();
  for (const contract of contracts) {
    contract.offer = {
      ...contract.offer,
      organizerSigner: signer,
      organizerSignedAt: at,
    };
    bookingReceipt(state, booking.id, contract, url(contract.id));
  }
  booking.approvedVersion = booking.version;
  booking.approvedBy = signer;
  booking.approvedAt = at;
}

export function bookingStage(state: Workspace, booking: Booking) {
  const mail = (state.bookingMail || []).filter(
    (m) => m.bookingId === booking.id && isCurrentBookingMail(m, booking),
  );
  const issue = mail.find(
    (m) =>
      ["invitation", "amendment", "contract", "receipt"].includes(m.kind) &&
      ["pending", "failed", "uncertain"].includes(m.status) &&
      (m.error || m.status !== "pending") &&
      (m.kind !== "contract" ||
        booking.members.some(
          (member) =>
            !member.exceptionResolution &&
            (!booking.confirmedAt || member.attendance === "played") &&
            m.id === "contract:" + member.contractId &&
            !state.contracts?.some((c) => c.id === member.contractId),
        )),
  );
  const targets =
    booking.artistFirst && booking.confirmedAt
      ? booking.members.filter((member) => member.attendance === "played")
      : booking.members;
  const paymentStates = booking.members.map((member) =>
    pendingReason(state, booking, member),
  );
  const expiredRequest = targets.some((member) =>
    state.invites.some(
      (invite) =>
        invite.id === member.contractId &&
        !invite.signedAt &&
        (invite.revoked || (invite.offer && invite.offer.returnBy < today())),
    ),
  );
  return deriveBookingStage({
    cancelled: Boolean(booking.cancelled),
    tentative: Boolean(booking.tentative),
    contractsSent:
      booking.contractsSentVersion === booking.version ||
      mail.some((m) => m.kind === "contract"),
    contractsHeld: booking.members.filter((member) => contractHeld(booking, member.id)).length,
    sourceError: booking.sourceError,
    mailIssue:
      issue?.error ||
      (issue ? "Check " + issue.kind + " delivery." : undefined) ||
      (expiredRequest
        ? "A signing link has expired or been revoked."
        : undefined),
    invited: mail.some((m) => (m.kind === "invitation" || (m.kind === "amendment" && m.to === booking.contactEmail)) && m.status === "sent"),
    registered: booking.members.length,
    expected: booking.expectedMembers,
    scheduled: Boolean(booking.performance),
    fee: booking.fee,
    issued: bookingRegistrationClosed(booking),
    signed: targets.filter((member) =>
      state.contracts?.some(
        (c) =>
          c.id === member.contractId && c.bookingVersion === booking.version,
      ),
    ).length,
    signatureTarget: targets.length,
    legacyApproval:
      (!booking.artistFirst || Boolean(booking.companyFirst)) && booking.approvedVersion !== booking.version,
    companyFirst: booking.companyFirst,
    venueSigned:
      booking.approvedVersion === booking.version ||
      (Boolean(booking.confirmedAt) && targets.length === 0),
    confirmed: Boolean(booking.confirmedAt),
    canConfirm: performanceStarted(booking, copenhagenDateTime()),
    paymentStates,
  });
}

export function resolveBookingException(
  state: Workspace,
  id: string,
  input: unknown,
) {
  const booking = activeBooking(state, id);
  if (booking.sourceError || !booking.confirmedAt || !booking.artistFirst)
    throw Error(
      "Confirm attendance for this booking before resolving an exception.",
    );
  const value = z
    .object({
      memberId: z.guid(),
      by: z.string().trim().min(2).max(300),
      reason: z.string().trim().min(5).max(1000),
      accepted: z.literal(true),
    })
    .parse(input);
  const member = booking.members.find((item) => item.id === value.memberId);
  if (
    !member ||
    (member.attendance !== "absent" && member.attendance !== "issue") ||
    member.paymentId
  )
    throw Error("Only an unresolved performance exception can be closed here.");
  if (member.exceptionResolution) return;
  member.exceptionResolution = {
    reason: value.reason,
    by: value.by,
    at: new Date().toISOString(),
  };
  for (const invite of state.invites)
    if (invite.id === member.contractId && !invite.signedAt)
      invite.revoked = true;
}
