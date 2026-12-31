import type { Workspace } from "@/lib/model";
import { bandPicture } from "@/lib/band-gradient";
import { assertCurrentAgreement, receiptContract } from "@/lib/contract-access";
import { acknowledgePrivacy } from "@/lib/privacy";
import { limitPublic } from "@/lib/public-limits";
import {
  fail,
  dispatchBookingMail,
  bookingReceiptUrl,
  findInvite,
  json,
  readState,
  RequestError,
  sameOrigin,
  workspaceOperation,
  withConflictRetry,
  writeState,
} from "@/lib/server";
import { today, hasCpr, signatureNameError, signsAs, needsCpr } from "@/lib/basics";
import { artistPerformanceSchema, contractPerformance, musicianSchema, musicianProfileSchema, performerSignatureSchema, type Invite, type SignedContract } from "@/lib/model";
import { bookingReceipt } from "@/lib/bookings";
type Context = { params: Promise<{ token: string }> };
export const maxDuration = 60;
function registrationOffer(invite: Invite) {
  if (invite.signedAt)
    throw new RequestError(
      "This contract has already been signed. Contact the venue if you need a copy.",
      409,
    );
  if (!invite.offer && !invite.musicianId && !invite.registration)
    throw new RequestError("Ask the venue for a new registration link.", 410);
  if (invite.offer && invite.offer.returnBy < today())
    throw new RequestError(
      "The signing deadline has passed. Ask the venue for a new link.",
      410,
    );
  return invite.offer ?? null;
}

const pictureOf = (state: Workspace, id?: string) => id ? bandPicture(state.bookings?.find((booking) => booking.id === id) ?? { id }) : undefined;
export async function GET(_req: Request, context: Context) {
  try {
    await limitPublic(_req, "register-read", 60, 60);
    const state = await readState();
    const token = (await context.params).token;
    if (new URL(_req.url).searchParams.has("receipt")) {
      const contract = receiptContract(state, token);
      await workspaceOperation("auditView", {
        viewer: "musician",
        bookingId: contract.bookingId,
        musicianId: contract.musicianId,
      });
      return json({ receipt: contract, picture: pictureOf(state, contract.bookingId) });
    }
    const invite = findInvite(state, token);
    assertCurrentAgreement(state, invite);
    const offer = registrationOffer(invite);
    const { performerEmail, ...publicOffer } = offer ?? {};
    const profile =
      invite.paymentId || invite.bookingId
        ? undefined
        : state.musicians.find((item) => item.id === invite.musicianId);
    const { name, legalName, email } = state.venue;
    return json({
      venue: { name, legalName, email },
      offer: offer ? publicOffer : null,
      signingOnly: Boolean(invite.paymentId || invite.bookingId),
      picture: pictureOf(state, invite.bookingId),
      performerName: invite.performer?.name,
      performance: invite.offer?.artistPerformance
        ? state.musicians.find((item) => item.id === invite.musicianId)
            ?.performance
        : undefined,
      masked: profile
        ? (await workspaceOperation("sensitiveView", { musicianId: profile.id })).records[0]
        : undefined,
      profile: profile
        ? {
            name: profile.name,
            band: profile.band,
            address: profile.address,
            email: profile.email,
            phone: profile.phone,
            payee: profile.payee,
            cvr: profile.cvr,
            performance: profile.performance,
          }
        : null,
    });
  } catch (error) {
    return fail(error);
  }
}
async function handlePost(req: Request, context: Context) {
  try {
    sameOrigin(req);
    const state = await readState();
    const invite = findInvite(state, (await context.params).token);
    assertCurrentAgreement(state, invite);
    const offer = registrationOffer(invite);
    const body = await req.json();
    const performance =
      !offer || offer.artistPerformance
        ? artistPerformanceSchema.parse(body.performance)
        : undefined;
    if (invite.paymentId || invite.bookingId) {
      if (!offer || !invite.performer || !invite.musicianId)
        throw new RequestError(
          "This contract is missing details. Contact the venue.",
          409,
        );
      const signature = performerSignatureSchema.parse(body.signature);
      if (
        signature.version !== offer.template.version ||
        typeof body.email !== "string" ||
        body.email.trim().toLowerCase() !== offer.performerEmail
      )
        throw new RequestError(
          "Use the email address the venue sent this link to.",
          403,
        );
      if (!signsAs(signature.name, invite.performer.name))
        throw new RequestError(signatureNameError(invite.performer.name), 400);
      const contract: SignedContract = {
        id: invite.id,
        ...(process.env.STAGEBOOK_STORAGE === "postgres" &&
            process.env.STAGEBOOK_BOOKING_SIGNING_SECRET && { linkKeyVersion: 2 as const }),
        paymentId: invite.paymentId,
        bookingId: invite.bookingId,
        bookingVersion: invite.bookingVersion,
        memberId: invite.memberId,
        musicianId: invite.musicianId,
        offer: {
          ...offer,
          ...(performance ? contractPerformance(performance) : {}),
        },
        performer: invite.performer,
        performerSigner: signature.name,
        performerSignedAt: new Date().toISOString(),
      };
      state.contracts ??= [];
      state.contracts.push(contract);
      if (performance) invite.offer = contract.offer;
      invite.signedAt = contract.performerSignedAt;
      const receiptSource =
        invite.bookingId ||
        (contract.offer.conditionsVersion ? invite.paymentId : undefined);
      if (receiptSource && contract.offer.organizerSignedAt)
        bookingReceipt(
          state,
          receiptSource,
          contract,
          bookingReceiptUrl(contract.id),
        );
      await writeState(state);
      if (receiptSource && (!invite.bookingId || process.env.STAGEBOOK_STORAGE === "postgres")) {
        try {
          await dispatchBookingMail(receiptSource);
        } catch {
          /* The saved outbox can retry. */
        }
      }
      return json({ ok: true, contract });
    }
    const privacyAcknowledgement = acknowledgePrivacy(body.privacyAcknowledged);
    const candidate = musicianProfileSchema.parse(body);
    const signature = offer
      ? performerSignatureSchema.parse(body.signature)
      : null;
    if (offer && candidate.email !== offer.performerEmail)
      throw new RequestError(
        "Use the email address the venue sent this link to.",
        403,
      );
    if (signature && !signsAs(signature.name, candidate.name))
      throw new RequestError(signatureNameError(candidate.name), 400);
    const index = state.musicians.findIndex((item) =>
      offer
        ? !item.mergedInto && item.email.toLowerCase() === candidate.email
        : item.id === invite.musicianId,
    );
    if (
      state.musicians.some(
        (item, position) =>
          !item.mergedInto &&
          item.email.toLowerCase() === candidate.email &&
          position !== index,
      )
    )
      throw new RequestError(
        "This email is already registered. Ask the venue to update your details.",
        409,
      );

    const at = new Date().toISOString();
    const existing = state.musicians[index];
    const input =
      existing?.sensitiveRef &&
      (existing.preferredPaymentType || "Bank transfer") ===
        (candidate.preferredPaymentType || "Bank transfer")
        ? candidate
        : musicianSchema.parse(body);
    if (needsCpr(input) && !input.cpr && !hasCpr(existing ?? {}))
      throw new RequestError("Enter your CPR number. The venue reports fees paid to you to SKAT.", 400);
    const profile = {
      ...input,
      privacyAcknowledgement,
      performance,
      cpr: input.cpr || existing?.cpr || "",
      cprOnFile: existing?.cprOnFile,
      id: existing?.id || crypto.randomUUID(),
      sensitiveRef: existing?.sensitiveRef,
      createdAt: existing?.createdAt || at,
      updatedAt: at,
    };
    if (existing) state.musicians[index] = profile;
    else state.musicians.push(profile);

    let contract: SignedContract | undefined;
    if (offer && signature) {
      const { name, email, address, phone, band, cvr, payee } = profile;
      contract = {
        id: invite.id,
        musicianId: profile.id,
        offer: {
          ...offer,
          ...(performance ? contractPerformance(performance) : {}),
        },
        performer: { name, email, address, phone, band, cvr, payee },
        performerSigner: signature.name,
        performerSignedAt: at,
      };
      state.contracts ??= [];
      state.contracts.push(contract);
      invite.signedAt = at;
    } else if (existing || !invite.registration) invite.revoked = true;
    await writeState(state);
    return json({ ok: true, contract });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request, context: Context) {
  try {
    await limitPublic(req, "register-write", 20, 600);
  } catch (error) {
    return fail(error);
  }
  return withConflictRetry(req, (attempt) => handlePost(attempt, context));
}
