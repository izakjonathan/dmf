import type { BookingMail } from "./bookings.ts";

type VenueBooking = {
  workflow: { label: string; action: string; reason?: string };
  performance?: unknown;
  members: readonly unknown[];
  expectedMembers: number;
  artistFirst?: boolean;
};

export function venueNextStep(booking: VenueBooking) {
  const { action, label, reason } = booking.workflow;
  if (label === "Complete" || label === "Cancelled") return null;
  if (action === "details")
    return {
      title: "Venue: review this booking",
      detail:
        mailIssueText(reason) || "Open Details to see what’s blocking it.",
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
        "Confirm below only if everyone played. If the lineup changed, open Details to record who played.",
    };
  if (action === "sign")
    return booking.artistFirst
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
      title: "Check the booking invitation",
      detail: "Open Details for the email status and registration links.",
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
) {
  const title = mailKinds[mail.kind];
  const uncertain = mail.status === "uncertain";
  const label = uncertain
    ? "Send unconfirmed"
    : mail.status === "sent"
      ? "Sent by Google"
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
