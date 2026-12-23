import type { BookingMail } from "./bookings.ts";

type VenueBooking = {
  workflow: { label: string; action: string; reason?: string };
  performance?: unknown;
  members: readonly unknown[];
  expectedMembers: number;
  artistFirst?: boolean;
  companyFirst?: boolean;
};

export function venueNextStep(booking: VenueBooking) {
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
      detail: "You have signed. Send each musician their contract to sign.",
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
        "Confirm only if everyone played. If the lineup changed, record who played and what changed.",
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
      title: "Venue: pay the ready musicians",
      detail: "Pay them outside Stagebook, then record the payments here.",
    };
  if (label === "Waiting for signatures")
    return {
      title: "Waiting for musician signatures",
      detail: "Each musician signs their own contract from their email.",
    };
  if (label === "Waiting for registrations")
    return !booking.performance
      ? {
          title: "Waiting for the band contact",
          detail:
            "They confirm the schedule and lineup in their private booking link.",
        }
      : {
          title: "Waiting for musician registrations",
          detail:
            "Each performer submits their own details using the shared link.",
        };
  if (reason) return { title: "Waiting for show day", detail: reason };
  if (!booking.performance || booking.members.length < booking.expectedMembers)
    return {
      title: booking.performance ? "Waiting for the musicians to register" : "Waiting for the band’s show details",
      detail: "The band adds them through their link. To send it yourself, copy it under Band links.",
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
    "Google hasn’t authorized Stagebook to send email. Ask the workbook owner to check email permissions.",
  MAIL_QUOTA:
    "Google’s daily sending limit was reached. Try again after the limit resets.",
  MAIL_ADDRESS: "Google rejected the address. Check it before retrying.",
  MAIL_ATTACHMENT:
    "Stagebook couldn’t attach the DMF PDF. Check the published template before retrying.",
  MAIL_TEST_RECIPIENT: "The staging mail policy blocked this message. Check the recipient and link origin.",
  MAIL_INACTIVE: "This signing request is no longer active.",
  MAIL_UNCERTAIN:
    "Google didn’t confirm the send. Check with the recipient before resending.",
  MAIL_STATUS_UNAVAILABLE:
    "Stagebook couldn’t verify the email status. Check with the recipient before resending.",
};

export function mailIssueText(reason?: string): string | undefined {
  if (!reason) return undefined;
  return Object.hasOwn(mailErrors, reason) ? mailErrors[reason] : reason;
}

export function bookingMailStatus(
  mail: Pick<BookingMail, "kind" | "status" | "error">,
  database = false,
) {
  const title = mailKinds[mail.kind];
  const providerNeutral = database || mail.kind === "amendment" || mail.kind === "cancellation";
  const uncertain = mail.status === "uncertain";
  const label = uncertain
    ? "Send unconfirmed"
    : mail.status === "sent"
      ? (providerNeutral ? "Sent" : "Sent by Google")
      : mail.status === "superseded"
        ? "No longer current"
        : mail.status === "failed"
          ? "Not sent"
          : mail.error
            ? "Waiting to send"
            : "Queued";
  const detail = uncertain
    ? (providerNeutral ? "Check with the recipient before resending." : mailErrors.MAIL_UNCERTAIN)
    : mailIssueText(mail.error);
  return { title, label, detail };
}

type InvitationMail = Pick<BookingMail, "kind" | "status" | "error">;

export function bookingInvitationProgress<T extends InvitationMail>(
  mail: readonly T[],
  database = false,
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
  const { label, detail } = bookingMailStatus(current, database);
  switch (current.status) {
    case "pending":
      return {
        label,
        detail:
          detail ||
          (database ? "Delivery is in progress. Refresh to check the status." :
            "Usually sent within about six minutes. Refresh to check before trying again."),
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
            ? "Google rejected the address. Correct the band contact’s email in the Bookings sheet."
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
  confirm: "Confirm performance",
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
    const invitation = bookingInvitationProgress(booking.mail || [], true);
    const invitationsPending =
      label === "Booked" &&
      !reason &&
      !booking.performance &&
      invitation.action === "refresh";
    const waiting = invitationsPending
      ? {
          title: "Waiting for the invitation email to be sent",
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
