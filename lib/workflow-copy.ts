import type { BookingMail } from "./bookings.ts";
import { calendarClock, showTimes, type VenueClock } from "./calendar-view.ts";
import { signatureCount } from "./contract-payment-view.ts";

type VenueBooking = {
  workflow: { label: string; action: string; reason?: string };
  performance?: unknown;
  members: readonly unknown[];
  expectedMembers: number;
  artistFirst?: boolean;
  companyFirst?: boolean;
  date?: string;
  slot?: unknown;
  contactName?: string;
  confirmedAt?: string;
};

const count = (value: number, word: string) => `${value} ${word}${value === 1 ? "" : "s"}`;

/** What the venue sees as the state of a booking. "Confirmed" is only said about the booking, never about the show. */
export const workflowLabel = ({ action, label }: VenueBooking["workflow"]) => (action === "confirm" ? "Who played?" : label);

/** A contract that is still open, said in a few words. `venue` is true when the venue is the one who has to act. */
export function contractGap(booking: VenueBooking & { cancelled?: boolean; members: Parameters<typeof signatureCount>[0]["members"] }) {
  if (booking.cancelled) return null;
  const { action } = booking.workflow;
  if (action === "sign") return { text: "Contract not signed", venue: true, action: "sign" as const };
  if (action === "send") return { text: "Contracts not sent", venue: true, action: "send" as const };
  const { signed, needed } = signatureCount(booking);
  if (!booking.confirmedAt || signed >= needed) return null;
  return { text: `${count(needed - signed, "signature")} missing`, venue: false, action: "none" as const };
}

export function venueNextStep(booking: VenueBooking, now: VenueClock = calendarClock()) {
  const { action, label, reason } = booking.workflow;
  if (label === "Cancelled" || (label === "Complete" && action === "none")) return null;
  if (action === "details")
    return {
      title: "Venue: review this booking",
      detail:
        mailIssueText(reason) || "Open the booking to see what’s blocking it.",
    };
  if (action === "book")
    return {
      title: "Not confirmed: pencilled in",
      detail: "Confirm the booking to email the band. Until then nothing is sent.",
    };
  if (action === "send")
    return {
      title: "Venue: send the contracts",
      detail: "You have signed. Tick who gets a contract, then send.",
    };
  if (action === "issue")
    return {
      title: "Venue: send signing requests",
      detail: "Stagebook emails each musician their own contract.",
    };
  if (action === "confirm")
    return {
      title: "Venue or staff: confirm attendance",
      detail:
        "Take the tick off anyone who did not play, then confirm.",
    };
  if (action === "sign")
    return booking.companyFirst
      ? { title: "Venue: sign first", detail: "Review and sign the terms, then send the contracts to the musicians." }
      : booking.artistFirst
      ? {
          title: "Venue: countersign",
          detail: "Review the agreements for the musicians who played.",
        }
      : {
          title: "Venue: sign first",
          detail: "Review the terms before sending contracts to the musicians.",
        };
  if (action === "pay")
    return {
      title: "Ready to pay",
      detail: "Pay from your bank, outside Stagebook. Then record the payment here.",
    };
  const unsigned = (booking.members as readonly { signed?: boolean; attendance?: string; exceptionResolution?: unknown }[])
    .filter((member) => !member.signed && member.attendance !== "absent" && !member.exceptionResolution).length;
  if (label === "Waiting for signatures")
    return {
      title: unsigned ? `Waiting for ${count(unsigned, "signature")}` : "Waiting for musician signatures",
      detail: "Each musician has a signing link in their email." +
        (booking.confirmedAt ? "" : " Stagebook reminds them in the last week before the show."),
    };
  if (label !== "Waiting for registrations" && reason) {
    const start = showTimes(booking as Parameters<typeof showTimes>[0])?.start;
    return booking.date === now.date
      ? { title: start ? `Tonight, starts ${start}` : "Tonight", detail: "Once the show starts, you can record who played." }
      : { title: "Ready for the show", detail: "Nothing to do now. On the night, record who played." };
  }
  if (!booking.performance)
    return {
      title: "Waiting for the band contact",
      detail: `${booking.contactName || "The band contact"} has a private link by email, and adds the show details and the lineup there.`,
    };
  const missing = booking.expectedMembers - booking.members.length;
  if (missing > 0 || label === "Waiting for registrations")
    return {
      title: missing > 0 ? `Waiting for ${count(missing, "musician")} to join` : "Waiting for the musicians to join",
      detail: `${booking.members.length} of ${booking.expectedMembers} have joined. Everyone adds their own details with the sign-up link.`,
    };
  return null;
}

type ArtistBooking = {
  isContact?: boolean;
  hasSchedule: boolean;
  registrationClosed: boolean;
  registered?: boolean;
};

export function artistNextStep(input: ArtistBooking) {
  if (input.registrationClosed)
    return input.isContact
      ? {
          title: "Registration is closed",
          detail:
            "Ask each musician to check their own inbox for the signing request. Contact the venue to change booking details.",
        }
      : {
          title: "Registration is closed",
          detail:
            "Check your inbox for your individual signing request. Contact the venue if you missed registration or need to change your details.",
        };
  if (input.isContact && !input.hasSchedule)
    return {
      title: "Confirm the schedule and lineup",
      detail:
        "Save the act details first. Then share the musician registration link with everyone performing.",
    };
  if (input.isContact)
    return {
      title: "Share the musician registration link",
      detail: input.registered
        ? "Your details are saved. Share only the musician link with any performers who still need to register."
        : "Share only the musician link, not this private booking page. If you’re performing, submit your own details too.",
    };
  if (input.registered)
    return {
      title: "Your details are saved",
      detail:
        "You don’t need to fill this in again. Look out for your individual signing request by email.",
    };
  return {
    title: "Register just yourself",
    detail:
      "Use the details and payment method you want the venue to use. Your signing request comes by email separately.",
  };
}

const mailKinds: Record<BookingMail["kind"], string> = {
  invitation: "Booking invitation",
  verification: "Private verification link",
  contract: "Contract to sign",
  reminder: "Reminder",
  amendment: "Booking amendment",
  cancellation: "Booking cancellation",
  approval: "Venue review request",
  receipt: "Signed contract",
  tariff: "Fee reminder",
};

const mailErrors: Record<string, string> = {
  MAIL_PERMISSION:
    "The mail provider refused the sender. Check the mail settings.",
  MAIL_QUOTA:
    "The daily sending limit was reached. Try again tomorrow.",
  MAIL_ADDRESS: "The address was rejected. Check it before retrying.",
  MAIL_ATTACHMENT:
    "Stagebook couldn’t attach the DMF PDF. Check the published template before retrying.",
  MAIL_TEST_RECIPIENT: "The staging mail policy blocked this message. Check the recipient and link origin.",
  MAIL_INACTIVE: "This signing request is no longer active.",
  MAIL_UNCERTAIN:
    "Check with the recipient before resending.",
  MAIL_STATUS_UNAVAILABLE:
    "Stagebook couldn’t verify the email status. Check with the recipient before resending.",
};

export function mailIssueText(reason?: string): string | undefined {
  if (!reason) return undefined;
  return Object.hasOwn(mailErrors, reason) ? mailErrors[reason] : reason;
}

export function bookingMailStatus(
  mail: Pick<BookingMail, "kind" | "status" | "error">,
) {
  const title = mailKinds[mail.kind];
  const uncertain = mail.status === "uncertain";
  const label = uncertain
    ? "Send unconfirmed"
    : mail.status === "sent"
      ? "Sent"
      : mail.status === "superseded"
        ? "No longer current"
        : mail.status === "failed"
          ? "Not sent"
          : mail.error
            ? "Waiting to send"
            : "Queued";
  const detail = uncertain
    ? mailErrors.MAIL_UNCERTAIN
    : mailIssueText(mail.error);
  return { title, label, detail };
}

type InvitationMail = Pick<BookingMail, "kind" | "status" | "error">;

export function bookingInvitationProgress<T extends InvitationMail>(
  mail: readonly T[],
) {
  // Overviews contain the mail log in creation order and mark old versions
  // and former contacts as superseded. Only report the newest current send.
  const current = mail.findLast(
    (entry) => entry.kind === "invitation" && entry.status !== "superseded",
  );
  if (!current)
    return {
      label: "No send recorded",
      detail:
        "If the band contact still needs access, share their private link with them only.",
      action: "copy" as const,
    };
  const { label, detail } = bookingMailStatus(current);
  switch (current.status) {
    case "pending":
      return {
        label,
        detail:
          detail ||
          "Delivery is in progress. Refresh to check the status.",
        action: current.error ? ("copy" as const) : ("refresh" as const),
      };
    case "sent":
      return {
        label,
        detail:
          "Inbox delivery isn’t confirmed. If it’s missing, ask the contact to check spam or share their private link with them only.",
        action: "copy" as const,
      };
    case "failed":
      return {
        label,
        detail:
          current.error === "MAIL_ADDRESS"
            ? "The address was rejected. Correct the band contact’s email under Change or cancel."
            : detail || "The email wasn’t sent. Check the recipient address.",
        action: current.error === "MAIL_ADDRESS" ? null : ("copy" as const),
      };
    default:
      return {
        label,
        detail:
          detail ||
          "Check with the band contact before sending anything again.",
        action: "copy" as const,
      };
  }
}

export const bookingActionLabels = {
  book: "Confirm booking",
  send: "Send contracts",
  confirm: "Record who played",
  sign: "Review and sign",
  pay: "Record payment",
  issue: "Issue signing requests",
  details: "Review issue",
} as const;

type BookingAction = keyof typeof bookingActionLabels;
export type WorkbenchGroup = "blockers" | "venue" | "waiting";
type WorkbenchBooking = VenueBooking & {
  id: string;
  date: string;
  dueOn: string;
  act: string;
  mail?: ReadonlyArray<Pick<BookingMail, "kind" | "status" | "error">>;
};

export function bookingDestination(
  id: string,
  action: BookingAction | "none" = "none",
) {
  const view =
    action === "sign"
      ? "review"
      : action === "pay"
        ? "bookingPayments"
        : "booking";
  return "/?" + view + "=" + encodeURIComponent(id) + (action === "confirm" ? "#confirm-performance" : "");
}

export function workbenchGroups<T extends WorkbenchBooking>(
  bookings: readonly T[],
) {
  const visible = bookings.flatMap((booking) => {
    const { action, label, reason } = booking.workflow;
    if (label === "Cancelled" || (label === "Complete" && action === "none")) return [];
    const key = Object.hasOwn(bookingActionLabels, action)
      ? (action as BookingAction)
      : "none";
    const hint = venueNextStep(booking);
    const group: WorkbenchGroup =
      // A pencilled booking is a possibility, not a to-do: it sits with the waiting items.
      key === "details" ? "blockers" : key === "none" || key === "book" ? "waiting" : "venue";
    const invitation = bookingInvitationProgress(booking.mail || []);
    const invitationsPending =
      label === "Booked" &&
      !reason &&
      !booking.performance &&
      invitation.action === "refresh";
    const waiting = invitationsPending
      ? {
          title: "Sending the invitation",
          detail: invitation.detail,
        }
      : hint;
    return [
      {
        booking,
        group,
        title:
          (group === "waiting" ? waiting?.title : hint?.title) ||
          "Check booking progress",
        detail: (group === "waiting" ? waiting?.detail : hint?.detail) || "",
        href: bookingDestination(booking.id, key),
        cta: key === "none" ? null : bookingActionLabels[key],
      },
    ];
  });
  return visible.sort((a, b) => {
    const priority = (item: typeof a) =>
      item.booking.workflow.action === "pay"
        ? item.booking.dueOn
        : item.booking.date;
    return (
      priority(a).localeCompare(priority(b)) ||
      a.booking.act.localeCompare(b.booking.act)
    );
  });
}
