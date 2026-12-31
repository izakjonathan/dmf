import { venueTemplate } from "@/lib/contract-conditions";
import { z } from "zod";
import { bandPicture } from "@/lib/band-gradient";
import { signingDeadline } from "@/lib/booking-basics";
import { activeBooking, approveBooking, contractsForCountersign, countersignBooking } from "@/lib/bookings";
import {
  venueSchema,
  type Workspace,
} from "@/lib/model";
import {
  admin,
  sameOrigin,
  readState,
  bookingSigningCredentials,
  bookingReceiptUrl,
  dispatchBookingMail,
  equals,
  fail,
  hash,
  json,
  RequestError,
  withConflictRetry,
  writeState,
} from "@/lib/server";

export const maxDuration = 60;
const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review"),
    id: z.guid(),
    timestamp: z.number().int(),
  }),
  z.object({
    action: z.literal("sign"),
    id: z.guid(),
    timestamp: z.number().int(),
    signer: z.string().trim().min(2).max(300),
    review: z.string().regex(/^[a-f0-9]{64}$/),
    accepted: z.literal(true),
  }),
]);

function reviewBooking(state: Workspace, id: string) {
  const booking = activeBooking(state, id);
  if (booking.sourceError) throw new RequestError(booking.sourceError, 409);
  if (booking.approvedVersion === booking.version)
    return { booking, data: null, review: "" };
  let contracts;
  const countersign = Boolean(booking.artistFirst && !booking.companyFirst);
  if (countersign) {
    try {
      contracts = contractsForCountersign(state, booking);
    } catch (error) {
      throw new RequestError((error as Error).message, 409);
    }
  }
  if (
    !booking.performance ||
    booking.members.length !== booking.expectedMembers
  )
    throw new RequestError(
      "Complete the schedule and all musician registrations before signing.",
      409,
    );
  if (!booking.fee)
    throw new RequestError(
      "Enter the fee per musician, or ask the band contact to provide it.",
      409,
    );
  const data = {
    id: booking.id,
    version: booking.version,
    sourceSignature: booking.sourceSignature,
    act: booking.act,
    date: booking.date,
    performance: booking.performance,
    fee: booking.fee,
    dueOn: booking.dueOn,
    returnBy: signingDeadline(booking.date, booking.companyFirst),
    organizer: venueSchema.parse(state.venue),
    members: booking.members
      .filter(
        (member) => !countersign || member.attendance === "played",
      )
      .map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email,
        method: member.paymentType || booking.paymentType,
      })),
    template: contracts?.[0]?.offer.template ?? venueTemplate,
    countersign,
    companyFirst: Boolean(booking.companyFirst),
    terms: contracts?.map((contract) => ({
      offer: contract.offer,
      performer: contract.performer,
      performerSigner: contract.performerSigner,
      performerSignedAt: contract.performerSignedAt,
    })),
  };
  return { booking, data, review: hash(JSON.stringify(data)) };
}

export async function GET(req: Request) {
  try {
    await admin();
    const id = z.guid().parse(new URL(req.url).searchParams.get("id"));
    const { booking, data, review } = reviewBooking(await readState(), id);
    // Beside the reviewed terms, not part of them: a new picture must not void the review.
    const picture = bandPicture(booking);
    if (!data) return json({ signed: true, picture });
    return json({ ...data, review, picture });
  } catch (error) {
    return fail(error);
  }
}

async function handlePost(req: Request) {
  try {
    sameOrigin(req);
    await admin();
    const input = requestSchema.parse(await req.json());
    if (Math.abs(Date.now() - input.timestamp) > 120000)
      throw new RequestError(
        "This request expired. Open the booking again.",
        403,
      );
    const state = await readState();
    const { booking, data, review } = reviewBooking(state, input.id);
    if (!data) {
      if (input.action === "sign")
        return json({
          message:
            "The venue signature is already saved. Check the contract status in Stagebook.",
        });
      throw new RequestError(
        "The venue has already signed this version.",
        409,
      );
    }
    if (input.action === "review") return json({ ...data, review });
    if (!equals(input.review, review))
      throw new RequestError(
        "The booking changed while you were reviewing it. Open the review again.",
        409,
      );
    if (data.countersign)
      countersignBooking(state, booking, input.signer, bookingReceiptUrl);
    else
      approveBooking(
        state,
        booking.id,
        { ...data, accepted: input.accepted, signer: input.signer },
        bookingSigningCredentials,
      );
    await writeState(state);
    if (booking.companyFirst && !booking.confirmedAt)
      return json({ message: "Venue signature saved. Now send the musicians their contracts." });
    const ids = new Set(
      booking.members
        .filter(
          (member) => (!data.countersign && !booking.companyFirst) || member.attendance === "played",
        )
        .map(
          (member) =>
            (data.countersign ? "receipt:" : "contract:") +
            member.contractId,
        ),
    );
    try {
      const result = await dispatchBookingMail();
      const sent = (result.state.bookingMail || []).filter(
        (mail: { id: string; status: string }) =>
          ids.has(mail.id) && mail.status === "sent",
      ).length;
      return json({
        message: `Venue signature saved. ${sent} of ${ids.size} ${data.countersign ? "signed copies" : "requests"} sent. Check Stagebook for individual email and signature status.`,
      });
    } catch {
      return json({
        message:
          "Venue signature saved. Email status is unconfirmed. Check Stagebook before retrying.",
      });
    }
  } catch (error) {
    return fail(error);
  }
}

export const POST = (req: Request) => withConflictRetry(req, handlePost);
