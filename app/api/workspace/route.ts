import { venueConditionsVersion, venueTemplate } from "@/lib/contract-conditions";
import { backgroundInput, setBackground } from "@/lib/background-picture";
import { BandPhotoError, deleteBandPhotos } from "@/lib/band-photo";
import { resetFailedMail } from "@/lib/workspace-db-mail";
import { z } from "zod";
import {
  dispatchBookingMail,
  admin,
  configured,
  metadata,
  fail,
  hash,
  json,
  paymentSigningPath,
  paymentSigningToken,
  probeContractEmail,
  readState,
  RequestError,
  sameOrigin,
  workspaceOperation,
  sendContractEmails,
  registrationToken,
  withConflictRetry,
  writeState,
  noteError,
} from "@/lib/server";
import { builtVersion, versionHeader } from "@/lib/app-version";
import { net, today } from "@/lib/basics";
import { clientWorkspace, publicMusician, paymentContractSchema, musicianEditSchema, musicianStatusSchema, setMusicianDeleted, paymentRecords, linkRefundToPayment, updateMusician, hasOtherPaymentPath, mergeMusicians, venueSchema, type Invite, type Workspace, issueVouchers } from "@/lib/model";
import { bookingSigningEligible } from "@/lib/bookings";
import { nextStartToday } from "@/lib/calendar-view";
import { copenhagenDateTime } from "@/lib/civil-date";
import { bookingView, workspaceView } from "@/lib/workspace-view";
import { reservedFiling } from "@/lib/payment-reporting";
export const maxDuration = 60;

// An authenticated visit needs one trip to the database, not metadata followed
// by independent reads for the dashboard and the booking desk.
async function deskResponse(req: Request) {
  if (!configured()) throw new RequestError("The workspace configuration is incomplete.", 503);
  try {
    await admin();
  } catch (error) {
    if (!(error instanceof RequestError) || error.status !== 401) throw error;
    const { initialized } = await metadata();
    return json({ mode: initialized ? "login" : "setup" });
  }
  const now = copenhagenDateTime();
  const day = now.date;
  const tag = req.headers.get("If-None-Match");
  const previous = tag?.match(/^"stagebook-desk-(\d+)-(\d{4}-\d{2}-\d{2})-(\d{2}:\d{2})?"$/);
  let state: Workspace | null;
  // When the next show starts, its attendance opens, so the saved copy is only good until then.
  if (previous?.[2] === day && (!previous[3] || now.time < previous[3]) && Number.isSafeInteger(Number(previous[1]))) {
    const result = await workspaceOperation("read", { ifRevision: Number(previous[1]) });
    if (result.unchanged) return new Response(null, {
      status: 304,
      headers: { "Cache-Control": "private, no-store", ETag: previous[0] },
    });
    state = result.state;
  } else {
    state = await readState();
  }
  if (!state?.auth) return json({ mode: "setup" });
  return json({ mode: "app", ...workspaceView(state) }, 200, {
    ETag: `"stagebook-desk-${state.revision}-${day}-${nextStartToday(state.bookings ?? [], now)}"`,
  });
}
async function contractResponse(id: string) {
  const { contract } = await workspaceOperation("contractView", { id });
  if (!contract) throw new RequestError("Contract not found.", 404);
  return json({ contract });
}
export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    if (params.get("desk") === "1" && params.size === 1) {
      const answer = await deskResponse(req);
      answer.headers.set(versionHeader, builtVersion);
      return answer;
    }
    await admin();
    if (params.get("emailCheck") === "1")
      return json(await probeContractEmail());
    const signingId = params.get("signing");
    const contractId = params.get("contract");
    if (signingId === null && contractId !== null) return await contractResponse(contractId);
    const state = await readState();
    if (signingId !== null) {
      const invite = activePaymentInvite(state, signingId);
      return json({ link: paymentSigningPath(invite) });
    }
    const musicianId = params.get("musician");
    if (musicianId !== null) {
      const profile = state.musicians.find(({ id }) => id === musicianId);
      if (!profile) throw new RequestError("Musician not found.", 404);
      const masked = (await workspaceOperation("sensitiveView", { musicianId })).records[0];
      return json({
        profile: publicMusician(profile),
        masked,
      });
    }
    return json({
      ...workspaceResponse(state),
    });
  } catch (error) {
    return fail(error);
  }
}
function workspaceResponse(state: Workspace) {
  const now = new Date().toISOString();
  let registrationLink = null;
  if (state.venue.legalName) {
    for (const invite of state.invites) {
      if (!invite.registration || invite.revoked || invite.expiresAt <= now)
        continue;
      const raw = registrationToken(invite.id);
      if (hash(raw) !== invite.hash) continue;
      registrationLink = {
        path: "/r/" + Buffer.from(raw, "hex").toString("base64url"),
        expiresAt: invite.expiresAt,
      };
      break;
    }
  }
  return { workspace: clientWorkspace(state), registrationLink };
}

function activePaymentInvite(state: Workspace, id: string) {
  const invite = state.invites.find((item) => item.id === id);
  if (invite?.bookingId) {
    const booking = state.bookings?.find((b) => b.id === invite.bookingId);
    if (
      !booking ||
      booking.cancelled ||
      booking.sourceError ||
      booking.approvedVersion !== booking.version ||
      !bookingSigningEligible(booking, invite.memberId) ||
      invite.bookingVersion !== booking.version ||
      invite.signedAt ||
      !invite.offer ||
      invite.offer.returnBy < today() ||
      invite.revoked
    )
      throw new RequestError("This signing link is no longer active.", 409);
    return invite;
  }
  if (
    !invite?.paymentId ||
    !invite.offer ||
    invite.revoked ||
    invite.signedAt ||
    invite.offer.returnBy < today() ||
    !state.payments.some(
      (payment) => payment.id === invite.paymentId && !payment.voidReason,
    )
  )
    throw new RequestError("This signing link is no longer active.", 409);
  return invite;
}

async function deliver(
  state: Workspace,
  invites: Invite[],
  project: typeof workspaceResponse,
) {
  try {
    const result = await sendContractEmails(invites);
    return json({
      ...project(result.state),
      delivery: result.delivery,
    });
  } catch (error) {
    if (!(error instanceof RequestError)) noteError(error);
    const message =
      error instanceof RequestError
        ? error.message
        : "The send could not be confirmed. Check the existing signing request or copy its link.";
    return json({
      ...project(state),
      delivery: { sent: 0, failed: invites.length, message },
    });
  }
}

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("venue"), data: venueSchema }),
  z.object({ action: z.literal("background"), data: backgroundInput }),
  z.object({ action: z.literal("payment"), data: z.unknown().optional() }),
  z.object({ action: z.literal("musician"), data: musicianEditSchema }),
  z.object({
    action: z.literal("mergeMusicians"),
    data: z.object({
      from: z.guid(),
      into: z.guid(),
      updatedAt: z.string(),
      email: z
        .string()
        .trim()
        .email()
        .transform((value) => value.toLowerCase()),
    }),
  }),
  z.object({ action: z.literal("deleteMusician"), data: musicianStatusSchema }),
  z.object({
    action: z.literal("restoreMusician"),
    data: musicianStatusSchema,
  }),
  z.object({
    action: z.literal("invite"),
    data: z.object({}),
  }),
  z.object({
    action: z.literal("sendContract"),
    data: z.object({ id: z.guid() }),
  }),
  z.object({
    action: z.literal("revoke"),
    data: z.object({ id: z.guid() }),
  }),
  z.object({
    action: z.literal("linkRefund"),
    data: z.object({ id: z.string().min(1).max(128), originalPaymentId: z.string().min(1).max(128) }),
  }),
  z.object({
    action: z.literal("void"),
    data: z.object({
      id: z.string(),
      reason: z.string().trim().min(5).max(300),
    }),
  }),
]);
async function handlePost(req: Request) {
  try {
    sameOrigin(req);
    await admin();
    const withDesk = new URL(req.url).searchParams.get("desk") === "1";
    const project = (state: Workspace) => ({
      ...workspaceResponse(state),
      ...(withDesk ? bookingView(state) : {}),
    });
    const input = request.parse(await req.json());
    const state = await readState();
    let unusedPicture: string | undefined;
    switch (input.action) {
      case "venue":
        state.venue = input.data;
        break;
      case "background":
        unusedPicture = await setBackground(state, input.data).catch((error) => {
          throw error instanceof BandPhotoError ? new RequestError(error.message) : error;
        });
        break;
      case "payment": {
        let payments;
        try {
          payments = paymentRecords(state, input.data, process.env.STAGEBOOK_STORAGE === "postgres");
        } catch (error) {
          if (error instanceof z.ZodError) throw error;
          throw new RequestError((error as Error).message);
        }
        if (payments.some((payment) => payment.paidOn > today()))
          throw new RequestError(
            "The actual payment date cannot be in the future.",
          );
        if (
          payments.some(
            (payment) =>
              payment.kind === "Payment" &&
              hasOtherPaymentPath(state, payment, true),
          )
        )
          throw new RequestError(
            "A booking payment already exists for this musician and performance. Use the booking payment record.",
          );
        const { contract } = z
          .object({ contract: paymentContractSchema.optional() })
          .parse(input.data);
        issueVouchers(state, payments);
        if (!contract) {
          state.payments.push(...payments);
          break;
        }
        if (payments.some(({ kind }) => kind !== "Payment"))
          throw new RequestError("Refunds do not generate signing requests.");
        if (contract.returnBy < today())
          throw new RequestError("Enter a signing deadline of today or later.");
        const { name, legalName, address, cvr, email, phone } =
          venueSchema.parse(state.venue);
        const { accepted, ...terms } = contract;
        const signedAt = new Date().toISOString();
        const invites: Invite[] = payments.map((payment) => {
          const artist = state.musicians.find(
            ({ id }) => id === payment.musicianId,
          )!;
          const id = crypto.randomUUID();
          return {
            id,
            hash: hash(paymentSigningToken(id)),
            musicianId: artist.id,
            paymentId: payment.id,
            expiresAt: terms.returnBy + "T23:59:59.999Z",
            performer: {
              name: artist.name,
              email: artist.email,
              address: artist.address,
              phone: artist.phone,
              band: payment.band,
              cvr: artist.cvr,
              payee: artist.payee,
            },
            offer: {
              ...terms,
              performerEmail: artist.email.toLowerCase(),
              artistPerformance: true,
              paymentType: payment.paymentType,
              performanceDate: payment.performedOn,
              payOn: payment.paidOn,
              fee: payment.amount,
              organizer: { name, legalName, address, cvr, email, phone },
              organizerSignedAt: signedAt,
              template: venueTemplate,
              conditionsVersion: venueConditionsVersion,
            },
          };
        });
        state.payments.push(...payments);
        state.invites.push(...invites);
        return deliver(await writeState(state), invites, project);
      }
      case "sendContract": {
        const invite = activePaymentInvite(state, input.data.id);
        if (invite.bookingId) {
          const mail = state.bookingMail?.find(
            (m) => m.id === "contract:" + invite.id,
          );
          if (mail?.status === "failed") {
            resetFailedMail(mail);
            await writeState(state);
          }
          const result = await dispatchBookingMail();
          return json({
            ...project(result.state),
            delivery: result.delivery,
          });
        }
        return deliver(state, [invite], project);
      }
      case "deleteMusician":
      case "restoreMusician": {
        const error = setMusicianDeleted(
          state,
          input.data,
          input.action === "deleteMusician",
        );
        if (error) throw new RequestError(error, 409);
        break;
      }
      case "mergeMusicians": {
        const error = mergeMusicians(state, input.data);
        if (error) throw new RequestError(error, 409);
        break;
      }
      case "musician": {
        const error = updateMusician(state, input.data);
        if (error) throw new RequestError(error, 409);
        break;
      }
      case "invite": {
        if (!state.venue.legalName)
          throw new RequestError(
            "Save your venue details before getting a registration link.",
          );
        const current = project(state);
        if (current.registrationLink) return json(current);
        const id = crypto.randomUUID();
        state.invites.push({
          id,
          hash: hash(registrationToken(id)),
          registration: true,
          expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
        });
        try {
          return json(project(await writeState(state)));
        } catch (error) {
          if (!(error instanceof RequestError) || error.status !== 409)
            throw error;
          const latest = project(await readState());
          if (!latest.registrationLink) throw error;
          return json(latest);
        }
      }
      case "revoke": {
        const invite = state.invites.find((item) => item.id === input.data.id);
        if (!invite) throw new RequestError("Link not found.", 404);
        invite.revoked = true;
        break;
      }
      case "linkRefund": {
        if (process.env.STAGEBOOK_STORAGE !== "postgres")
          throw new RequestError("Refund linking is available in the database workspace.", 409);
        const index = state.payments.findIndex(item => item.id === input.data.id);
        if (index < 0) throw new RequestError("Refund not found.", 404);
        try {
          state.payments[index] = linkRefundToPayment(state.payments, state.payments[index], input.data.originalPaymentId);
        } catch (issue) {
          throw new RequestError((issue as Error).message, 409);
        }
        break;
      }
      case "void": {
        const payment = state.payments.find(
          (item) => item.id === input.data.id && !item.voidReason,
        );
        if (!payment) throw new RequestError("Payment not found.", 404);
        if (state.payments.some(item => item.kind === "Refund" && !item.voidReason && item.originalPaymentId === payment.id))
          throw new RequestError("Reconcile the linked refunds before voiding this payment.", 409);
        if (reservedFiling(state, payment.id))
          throw new RequestError("This payment belongs to an eIndkomst batch. Reconcile the original filing before correcting the payment.", 409);
        const balance = state.payments
          .filter(
            (item) =>
              item.musicianId === payment.musicianId && item.id !== payment.id,
          )
          .reduce((sum, item) => sum + net(item), 0);
        if (balance < 0)
          throw new RequestError(
            "Correct the related refund before voiding this payment.",
          );
        payment.voidReason = input.data.reason;
        if (payment.kind === "Payment" && payment.bookingId) {
          const member = state.bookings
            ?.find((b) => b.id === payment.bookingId)
            ?.members.find((m) => m.paymentId === payment.id);
          if (member) member.paymentId = undefined;
        }
        for (const invite of state.invites)
          if (invite.paymentId === payment.id && !invite.signedAt)
            invite.revoked = true;
        break;
      }
    }
    const saved = await writeState(state);
    await deleteBandPhotos([unusedPicture]).catch(() => undefined);
    return json(project(saved));
  } catch (error) {
    return fail(error);
  }
}

export const POST = (req: Request) => withConflictRetry(req, handlePost);
