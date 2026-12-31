import { BandPhotoError, deleteBandPhotos, setBandPhoto } from "@/lib/band-photo";
import { bankRequestStatus, requestBankDetails } from "@/lib/bank-request";
import { resetFailedMail } from "@/lib/workspace-db-mail";
import { z } from "zod";
import { copenhagenDateTime } from "@/lib/civil-date";
import {
  admin,
  bookingSigningCredentials,
  appOrigin,
  bookingToken,
  bookingReceiptUrl,
  dispatchBookingMail,
  fail,
  hash,
  token,
  RequestError,
  json,
  paymentSigningPath,
  readState,
  sameOrigin,
  workspaceOperation,
  withConflictRetry,
  writeState,
} from "@/lib/server";
import { dateAttendancePlan } from "@/lib/booking-basics";
import { approveBooking, activeBooking, bookingGuestId, bookingRegistrationClosed, bookingRegistrationExpired, registrationMail, issueBookingContracts, contactBookingId, reissueBookingContract, reopenBooking, bookingSigningEligible, releaseCompanyContracts, sendBookingContracts, confirmTentativeBooking, isCurrentBookingMail, confirmBooking, markBookingsPaid, resolveBookingException, paidSchema } from "@/lib/bookings";
import { longDate, today } from "@/lib/basics";
import { artistPerformanceSubmissionSchema, date } from "@/lib/model";
import { BookingChangeError, changeBooking } from "@/lib/booking-changes";
import { bookingView, workspaceView } from "@/lib/workspace-view";
export const maxDuration = 60;
const staffLinksRetired = () =>
  json({ error: "Staff links are no longer active." }, 410);

export async function GET(req: Request) {
  try {
    if (new URL(req.url).searchParams.has("night")) return staffLinksRetired();
    await admin();
    const state = await readState();
    const bookingId = new URL(req.url).searchParams.get("accounts");
    if (bookingId) {
      const booking = state.bookings?.find((b) => b.id === bookingId);
      if (!booking) throw Error("Booking not found.");
      const { records } = booking.members.length
        ? await workspaceOperation("sensitiveView", { bookingId })
        : { records: [] };
      return json({
        accounts: booking.members.map((member) => {
          const musician = state.musicians.find(
            (m) => m.id === member.musicianId,
          );
          const payout = member.payout || musician;
          const masked = records.find(
            (entry: { id: string }) => entry.id === member.id,
          );
          return {
            memberId: member.id,
            name: member.name,
            email: member.email,
            registration: masked?.registration,
            account: masked?.account,
            iban: masked?.iban,
            mobilePayNumber: masked?.mobilePayNumber,
            changedSince: masked?.changedSince,
            payee: payout?.payee,
            cvr: payout?.cvr,
            request: bankRequestStatus(state, booking.id, member.id),
          };
        }),
      });
    }
    return json(bookingView(state));
  } catch (error) {
    return fail(error);
  }
}
const actionSchema = z.object({
  action: z.enum([
    "createBooking",
    "confirmTentative",
    "sendContracts",
    "ticketSales",
    "issueContracts",
    "resolveException",
    "approve",
    "attendance",
    "attendanceDate",
    "paid",
    "link",
    "contactLink",
    "signingLink",
    "receiptLink",
    "retry",
    "resendInvitation",
    "requestBank",
    "reissue",
    "correctBooking",
    "amendBooking",
    "cancelBooking",
    "technicalSchedule",
    "venueNotes",
    "picture",
    "staffLink",
    "revokeStaff",
  ]),
  id: z.guid().optional(),
  data: z.unknown().optional(),
});
async function handlePost(req: Request) {
  try {
    sameOrigin(req);
    const params = new URL(req.url).searchParams;
    if (params.has("night")) return staffLinksRetired();
    await admin();
    const project = params.get("desk") === "1" ? workspaceView : bookingView;
    const input = actionSchema.parse(await req.json());
    if (input.action === "staffLink" || input.action === "revokeStaff") return staffLinksRetired();
    if (input.action === "createBooking") {
      const data = z
        .object({
          requestId: z.guid(),
          date,
          act: z.string().trim().min(1).max(300).regex(/^[^=]/),
          contactName: z.string().trim().min(1).max(300).regex(/^[^=]/),
          contactEmail: z
            .string()
            .trim()
            .email()
            .max(254)
            .toLowerCase()
            .regex(/^[^=]/),
          contactPhone: z
            .string()
            .trim()
            .max(50)
            .regex(/^[+0-9 ()-]*$/)
            .optional(),
          start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid start time."),
          end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid end time."),
          venueNotes: z.string().trim().max(1000).optional(),
          booker: z.string().trim().min(1).max(300).regex(/^[^=]/),
          fee: z.number().int().positive().max(100000000),
          ticketPrice: z.number().int().min(0).max(100000000),
          /** Pencilled in: saved and shown on the calendar, but the band is not emailed yet. */
          tentative: z.boolean().optional(),
        })
        .refine((value) => value.start !== value.end, {
          message: "The end time must differ from the start time.",
          path: ["end"],
        })
        .parse(input.data);
      const result = await workspaceOperation("createBooking", { booking: data });
      if (data.tentative)
        return json({ ...project(result.state), bookingDate: data.date, message: "Saved as not confirmed. Nothing was sent to the band." });
      if (process.env.STAGEBOOK_STORAGE === "postgres") {
        try {
          const mailed = await dispatchBookingMail(data.requestId);
          return json({ ...project(mailed.state), bookingDate: data.date, delivery: mailed.delivery });
        } catch { /* The saved invitation remains available to the delivery worker. */ }
      }
      return json({
        ...project(result.state),
        bookingDate: data.date,
        message: "Booking saved. The invitation is queued.",
      });
    }
    if (input.action === "ticketSales") {
      const { sold } = z
        .object({ sold: z.number().int().min(0).max(1000000) })
        .parse(input.data);
      if (!input.id) throw new RequestError("Choose a booking.");
      const result = await workspaceOperation("ticketSales", { id: input.id, sold });
      return json({
        ...project(result.state),
        message: "Ticket sales saved.",
      });
    }
    const state = await readState();
    if (input.action === "link" || input.action === "contactLink") {
      const booking = state.bookings?.find(
        (b) => b.id === input.id && !b.cancelled,
      );
      if (!booking || booking.retentionArchived || booking.sourceError)
        throw new RequestError("This booking is unavailable.", 404);
      if (bookingRegistrationExpired(booking))
        throw new RequestError("This registration link has expired. Contact the venue.", 410);
      if (bookingRegistrationClosed(booking))
        throw new RequestError("Registration is closed. Review the current booking instead.", 409);
      return json({
        link:
          "/b/" +
          bookingToken(
            input.action === "contactLink"
              ? contactBookingId(booking)
              : bookingGuestId(booking),
          ),
      });
    }
    if (input.action === "receiptLink") {
      const { mailId } = z.object({ mailId: z.string() }).parse(input.data);
      const mail = state.bookingMail?.find(
        (m) =>
          m.id === mailId && m.kind === "receipt" && m.bookingId === input.id,
      );
      const contract =
        mail &&
        state.contracts?.find(
          (c) =>
            c.id === mail.id.slice(8) &&
            c.bookingId === input.id &&
            c.offer.organizerSignedAt &&
            Date.parse(c.offer.organizerSignedAt) + 365 * 86400000 > Date.now(),
        );
      if (!contract)
        throw new RequestError(
          "No current copy is available for this email.",
          404,
        );
      return json({
        link: new URL(bookingReceiptUrl(contract.id)).pathname + "?receipt=1",
      });
    }
    if (input.action === "signingLink") {
      const memberId = z
        .object({ memberId: z.guid() })
        .parse(input.data).memberId;
      const booking = state.bookings?.find(
        (b) =>
          b.id === input.id &&
          !b.cancelled &&
          !b.sourceError &&
          bookingRegistrationClosed(b),
      );
      const member = booking?.members.find((m) => m.id === memberId);
      const invite =
        member &&
        state.invites.find(
          (i) =>
            i.id === member.contractId &&
            !i.revoked &&
            !i.signedAt &&
            i.bookingVersion === booking?.version,
        );
      if (booking && !bookingSigningEligible(booking, memberId))
        throw new RequestError("The signing request is held until the venue signs and the musician’s performance is confirmed.", 409);
      if (!invite || (invite.offer && invite.offer.returnBy < today()))
        throw Error("Reissue the contract to create an active signing link.");
      return json({ link: paymentSigningPath(invite) });
    }
    if (input.action === "issueContracts") {
      const booking = activeBooking(state, input.id || "");
      if (!booking.artistFirst || booking.companyFirst)
        throw new RequestError(
          "This booking uses the existing venue-first approval.",
        );
      issueBookingContracts(state, booking, booking, bookingSigningCredentials);
      const saved = await writeState(state);
      try {
        const result = await dispatchBookingMail();
        return json({ ...project(result.state), delivery: result.delivery });
      } catch {
        return json({
          ...project(saved),
          warning: "Contracts queued. Check email status for delivery.",
        });
      }
    }
    if (input.action === "approve") {
      if (!input.id) throw Error("Choose a booking.");
      if (activeBooking(state, input.id).companyFirst)
        throw new RequestError("Review and sign the current terms from the booking’s signing page.", 409);
      approveBooking(state, input.id, input.data, bookingSigningCredentials);
    }
    const rowChecks = new Set<string>();
    let bookingNoticeQueued = false;
    if (input.action === "technicalSchedule") {
      const booking = activeBooking(state, input.id || "");
      if (
        !booking.performance ||
        bookingRegistrationClosed(booking) ||
        booking.sourceError
      )
        throw new RequestError(
          "Reopen contract terms before changing the schedule.",
          409,
        );
      const overrides = z
        .object({
          technicalNotes: z.string().trim().max(1000),
        })
        .parse(input.data);
      booking.performance = artistPerformanceSubmissionSchema.parse({
        ...booking.performance,
        ...overrides,
      });
      if (booking.artistFirst) rowChecks.add(booking.id);
    }
    let unusedPhoto: string | undefined;
    if (input.action === "picture") {
      unusedPhoto = await setBandPhoto(activeBooking(state, input.id || ""), input.data).catch((error) => {
        throw error instanceof BandPhotoError ? new RequestError(error.message) : error;
      });
    }
    if (input.action === "venueNotes") {
      const booking = activeBooking(state, input.id || "");
      if (booking.cancelled || booking.sourceError)
        throw new RequestError("This booking can no longer be changed.", 409);
      const { venueNotes } = z
        .object({ venueNotes: z.string().trim().max(1000) })
        .parse(input.data);
      if (venueNotes) booking.venueNotes = venueNotes;
      else delete booking.venueNotes;
    }
    if (input.action === "confirmTentative") {
      if (!input.id) throw new RequestError("Choose a booking.");
      confirmTentativeBooking(state, input.id, { by: "Venue" }, id => appOrigin() + "/b/" + bookingToken(id));
    }
    if (input.action === "sendContracts") {
      if (!input.id) throw new RequestError("Choose a booking.");
      const { memberIds } = z.object({ memberIds: z.array(z.guid()).min(1).max(100).optional() }).parse(input.data ?? {});
      sendBookingContracts(state, input.id, "Venue", bookingSigningCredentials, memberIds);
    }
    if (input.action === "correctBooking") {
      if (!input.id) throw new RequestError("Choose a booking.");
      reopenBooking(state, input.id, input.data);
    }
    if (input.action === "amendBooking" || input.action === "cancelBooking") {
      if (process.env.STAGEBOOK_STORAGE !== "postgres" || !input.id)
        throw new RequestError("Choose a database booking.", 409);
      bookingNoticeQueued = changeBooking(state, input.id, input.action === "amendBooking" ? "amendment" : "cancellation",
        input.data, id => appOrigin() + "/b/" + bookingToken(id), Boolean(process.env.STAGEBOOK_BOOKING_SIGNING_SECRET));
    }
    if (input.action === "reissue") {
      const value = z
        .object({ memberId: z.guid(), returnBy: date })
        .parse(input.data);
      if (!input.id) throw new RequestError("Choose a booking.");
      reissueBookingContract(
        state,
        input.id,
        value.memberId,
        value.returnBy,
        bookingSigningCredentials,
      );
    }
    if (input.action === "resolveException") {
      if (!input.id) throw new RequestError("Choose a booking.");
      resolveBookingException(state, input.id, input.data);
      rowChecks.add(input.id);
    }
    if (input.action === "attendanceDate") {
      const value = z
        .object({
          date,
          by: z.string().trim().min(2).max(300),
          acts: z.array(z.object({
            id: z.guid(),
            version: z.number().int().positive(),
            members: z.array(z.guid()).min(1),
          })).min(1),
          asAgreed: z.literal(true),
        })
        .parse(input.data);
      const { acts, available } = dateAttendancePlan(
        (state.bookings || []).filter((booking) => booking.date === value.date), value.date, copenhagenDateTime(),
      );
      const reviewed = new Map(value.acts.map((act) => [act.id, act]));
      if (!available || reviewed.size !== acts.length || reviewed.size !== value.acts.length ||
          acts.some((booking) => {
            const entry = reviewed.get(booking.id);
            if (!entry || entry.version !== booking.version) return true;
            const lineup = new Set(entry.members);
            return lineup.size !== entry.members.length || lineup.size !== booking.members.length ||
              booking.members.some((member) => !lineup.has(member.id));
          })) {
        throw new RequestError(
          "This date or lineup changed. Refresh Calendar, or record any exceptions on the individual act.", 409,
        );
      }
      for (const booking of acts) {
        if (booking.artistFirst) rowChecks.add(booking.id);
        confirmBooking(state, booking.id, {
          by: value.by,
          note: "",
          members: booking.members.map((m) => ({ id: m.id, status: "played" })),
        });
        releaseCompanyContracts(state, booking, bookingSigningCredentials);
      }
    }
    if (input.action === "attendance") {
      if (!input.id) throw Error("Choose a booking.");
      const booking = activeBooking(state, input.id);
      if (booking.artistFirst) rowChecks.add(booking.id);
      confirmBooking(state, input.id, input.data);
      releaseCompanyContracts(state, booking, bookingSigningCredentials);
    }
    if (input.action === "paid") {
      const data = paidSchema.parse(input.data);
      for (const { bookingId } of data.members)
        if (activeBooking(state, bookingId).artistFirst)
          rowChecks.add(bookingId);
      markBookingsPaid(state, data);
    }
    if (input.action === "requestBank") {
      const { memberId } = z.object({ memberId: z.guid() }).parse(input.data);
      const booking = activeBooking(state, input.id || ""), secret = token();
      requestBankDetails(state, booking.id, memberId, {
        hash: hash(secret), url: appOrigin() + "/b/" + bookingToken(bookingGuestId(booking)) + "?bank=" + secret,
      });
    }
    if (input.action === "resendInvitation") {
      const booking = state.bookings?.find(
        (b) => b.id === input.id && !b.cancelled && !b.retentionArchived && !b.sourceError,
      );
      if (booking && bookingRegistrationExpired(booking))
        throw new RequestError("This registration link has expired. Contact the venue.", 410);
      if (!booking || bookingRegistrationClosed(booking))
        throw new RequestError(
          "Choose an open booking with a current contact.",
          409,
        );
      const entries = (state.bookingMail ??= []);
      const previous = entries
        .filter(
          (m) =>
            m.bookingId === booking.id &&
            m.kind === "invitation" &&
            m.to === booking.contactEmail,
        )
        .at(-1);
      if (previous && Date.now() - Date.parse(previous.createdAt) < 60000)
        throw new RequestError(
          "Wait one minute before resending the invitation.",
          429,
        );
      for (const mail of entries)
        if (
          mail.bookingId === booking.id &&
          mail.kind === "invitation" &&
          mail.status === "pending"
        )
          mail.status = "superseded";
      const root = appOrigin() + "/b/";
      entries.push({
        id: "invitation:" + crypto.randomUUID(),
        bookingId: booking.id,
        sourceVersion: booking.sourceVersion || 1,
        to: booking.contactEmail,
        kind: "invitation",
        status: "pending",
        createdAt: new Date().toISOString(),
        subject: "Booking invitation · " + booking.act + " · " + longDate(booking.date),
        body:
          "Complete the schedule using your private contact link:\n" +
          root +
          bookingToken(contactBookingId(booking)) +
          "\n\nForward this registration form to every musician:\n" +
          root +
          bookingToken(bookingGuestId(booking)),
      });
    }
    if (input.action === "retry") {
      const mailId = z.object({ mailId: z.string() }).parse(input.data).mailId;
      const mail = state.bookingMail?.find(
        (m) => m.id === mailId && m.bookingId === input.id,
      );
      const booking = state.bookings?.find((b) => b.id === input.id);
      if (mail && booking && registrationMail(mail) && bookingRegistrationExpired(booking))
        throw new RequestError("This registration link has expired. Contact the venue.", 410);
      if (
        !mail ||
        mail.status !== "failed" ||
        !booking ||
        mail.kind === "verification" ||
        (mail.kind === "contract" && !bookingSigningEligible(booking, mail.memberId)) ||
        !isCurrentBookingMail(mail, booking)
      )
        throw Error(
          "Only a confirmed failed email can be retried. Copy the link for an unconfirmed delivery.",
        );
      resetFailedMail(mail);
    }
    const saved = await writeState(state);
    await deleteBandPhotos([unusedPhoto]).catch(() => undefined);
    if (bookingNoticeQueued || ["approve", "retry", "reissue", "confirmTentative", "sendContracts", "requestBank"].includes(input.action) ||
        (process.env.STAGEBOOK_STORAGE === "postgres" && ["attendance", "attendanceDate", "resendInvitation"].includes(input.action))) {
      try {
        const result = await dispatchBookingMail(input.id);
        return json({ ...project(result.state), delivery: result.delivery });
      } catch {
        return json({
          ...project(saved),
          warning:
            "Saved. Email delivery is unconfirmed. Check the email status or copy the link.",
        });
      }
    }
    return json(project(saved));
  } catch (error) {
    if (error instanceof BookingChangeError) return json({ error: error.message }, 409);
    // A plain Error carries a message written for the venue. Anything else came from the system: noted in the log, not shown.
    if (error instanceof Error && error.constructor === Error && !("code" in error))
      return json({ error: error.message }, 400);
    return fail(error);
  }
}

export const POST = (req: Request) => withConflictRetry(req, handlePost);
