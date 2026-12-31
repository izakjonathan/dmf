import { bandPicture } from "@/lib/band-gradient";
import { BandPhotoError, deleteBandPhotos, setBandPhoto } from "@/lib/band-photo";
import { bankRequestOpen, saveBankDetails } from "@/lib/bank-request";
import { bookingTicketPrice } from "@/lib/booking-change-rules";
import { acknowledgePrivacy } from "@/lib/privacy";
import { limitPublic } from "@/lib/public-limits";
import { z } from "zod";
import { longDate, hasCpr, needsCpr } from "@/lib/basics";
import { artistPerformanceSubmissionSchema, musicianSchema, musicianProfileSchema, publicMusician, venueSchema, type Workspace } from "@/lib/model";
import {
  appOrigin,
  bookingToken,
  bookingTokenMatches,
  bookingSigningCredentials,
  dispatchBookingMail,
  fail,
  hash,
  json,
  readState,
  RequestError,
  sameOrigin,
  workspaceOperation,
  token,
  withConflictRetry,
  writeState,
} from "@/lib/server";
import {
  bookingGuestId,
  bookingRegistrationClosed,
  bookingRegistrationExpired,
  contactBookingId,
  issueBookingContracts,
  type Booking,
} from "@/lib/bookings";
export const maxDuration = 60;
type Context = { params: Promise<{ token: string }> };
function findBooking(state: Workspace, raw: string) {
  if (!/^[a-f0-9]{64}$/.test(raw))
    throw new RequestError("This link doesn’t work. Check that you opened all of it, or ask the venue for a new one.", 404);
  const booking = state.bookings?.find(
    (b) =>
      bookingTokenMatches(bookingGuestId(b), raw) ||
      bookingTokenMatches(contactBookingId(b), raw),
  );
  if (
    !booking ||
    booking.cancelled ||
    booking.tentative ||
    booking.retentionArchived ||
    booking.sourceError
  )
    throw new RequestError("This booking is cancelled, or the link is out of date. Contact the venue, or ask them for a new link.", 404);
  return booking;
}
function registrationExpired() {
  return new RequestError("This registration link has expired. Contact the venue.", 410);
}
function verify(state: Workspace, booking: Booking, raw: string) {
  if (!/^[a-f0-9]{64}$/.test(raw))
    throw new RequestError("Open the verification link in your email.", 403);
  const proof = state.bookingVerifications?.find(
    (p) =>
      p.bookingId === booking.id &&
      p.hash === hash(raw) &&
      !p.purpose &&
      !p.usedAt &&
      p.expiresAt > new Date().toISOString(),
  );
  if (!proof)
    throw new RequestError(
      "Verification expired. Request a new email link.",
      403,
    );
  return proof;
}
/** The link that only adds a bank account. It works after the contracts are signed, when registration is closed. */
function bankProof(state: Workspace, booking: Booking, raw: string) {
  const proof = /^[a-f0-9]{64}$/.test(raw)
    ? state.bookingVerifications?.find((p) => p.purpose === "bank" && p.bookingId === booking.id && p.hash === hash(raw)) : undefined;
  if (!proof || !bankRequestOpen(state, proof))
    throw new RequestError("This link has been used or has expired. Ask the venue for a new one.", 410);
  return proof;
}
function publicDetails(state: Workspace, booking: Booking) {
  const required = booking.confirmedAt
    ? booking.members.filter((member) => member.attendance === "played")
    : booking.members;
  const signedContracts = new Set((state.contracts ?? [])
    .filter((contract) => contract.bookingId === booking.id && contract.bookingVersion === booking.version)
    .map((contract) => contract.id));
  const activePayments = new Set(state.payments.filter((payment) => !payment.voidReason).map((payment) => payment.id));
  const isPaid = (member: Booking["members"][number]) =>
    Boolean(member.paymentId && activePayments.has(member.paymentId));
  return {
    booking: {
      date: booking.date,
      act: booking.act,
      picture: bandPicture(booking),
      expectedMembers: booking.expectedMembers,
      registered: booking.members.length,
      performance: booking.performance,
      slot: booking.slot,
      venueNotes: booking.venueNotes,
      approved: bookingRegistrationClosed(booking),
      venueSigned: booking.approvedVersion === booking.version,
      attendanceRecorded: Boolean(booking.confirmedAt),
      companyFirst: booking.companyFirst,
      progress: {
        required: booking.confirmedAt ? required.length : Math.max(required.length, booking.expectedMembers),
        signed: required.filter((member) => member.contractId && signedContracts.has(member.contractId)).length,
        paid: required.filter(isPaid).length,
        paymentReview: Boolean(booking.confirmedAt && booking.members.some((member) =>
          member.attendance !== "played" && !member.exceptionResolution && !isPaid(member))),
      },
      registrationExpired: bookingRegistrationExpired(booking),
      artistFirst: booking.artistFirst,
      venueFee: Boolean((booking.artistFirst || booking.venueFeeAgreed) && booking.fee),
      fee: booking.fee,
      paymentType: booking.paymentType,
      dueOn: booking.dueOn,
    },
    venue: {
      name: state.venue.name,
      email: state.venue.email,
      legalName: state.venue.legalName,
      address: state.venue.address,
      phone: state.venue.phone,
    },
  };
}
function contactDetails(booking: Booking, raw: string, verifiedEmail?: string, state?: Workspace) {
  const isContact = bookingTokenMatches(contactBookingId(booking), raw) ||
    Boolean(verifiedEmail && verifiedEmail === booking.contactEmail);
  if (!isContact) return { isContact };
  const price = bookingTicketPrice(booking);
  const ticketPrice = price === undefined ? undefined : Math.round(price * 100);
  // Names and progress only: the band contact never sees another musician's personal details.
  const members = booking.members.map((member) => ({
    name: member.name,
    signed: Boolean(state?.contracts?.some((c) => c.id === member.contractId && c.bookingVersion === booking.version)),
  }));
  // The privacy notice covers what the contact sends in, so a picture comes after it.
  const canAddPicture = Boolean(booking.contactPrivacyAcknowledgement) && !bookingRegistrationExpired(booking);
  return { isContact, promotion: booking.promotion, ticketPrice, members, canAddPicture };
}
export async function GET(req: Request, context: Context) {
  try {
    await limitPublic(req, "booking-read", 120, 60);
    const state = await readState();
    const raw = (await context.params).token;
    const booking = findBooking(state, raw);
    const bank = new URL(req.url).searchParams.get("bank");
    if (bank !== null) {
      const { memberId } = bankProof(state, booking, bank);
      return json({ act: booking.act, date: booking.date, picture: bandPicture(booking), venue: state.venue.name,
        name: booking.members.find((member) => member.id === memberId)?.name });
    }
    const expired = bookingRegistrationExpired(booking);
    const closed = bookingRegistrationClosed(booking);
    const lineupComplete = booking.performance && booking.members.length === booking.expectedMembers;
    if (expired && !closed && !booking.confirmedAt && !lineupComplete) throw registrationExpired();
    const sharedPath = "/b/" + bookingToken(bookingGuestId(booking));
    const proofToken = new URL(req.url).searchParams.get("verify");
    // Closed registrations can show booking progress without an unexpired musician proof.
    if (!proofToken || closed || expired)
      return json({
        ...publicDetails(state, booking),
        ...contactDetails(booking, raw, undefined, state),
        sharedPath,
      });
    const proof = verify(state, booking, proofToken);
    const profile =
      state.musicians.find(
        (m) =>
          m.id ===
          booking.members.find((member) => member.email === proof.email)
            ?.musicianId,
      ) ||
      state.musicians.find(
        (m) => !m.deletedAt && m.email.toLowerCase() === proof.email,
      );
    const masked = profile
      ? (await workspaceOperation("sensitiveView", { musicianId: profile.id })).records[0]
      : undefined;
    return json({
      ...publicDetails(state, booking),
      email: proof.email,
      ...contactDetails(booking, raw, proof.email, state),
      sharedPath,
      profile: profile ? publicMusician(profile) : null,
      masked,
      paymentType: booking.members.find((m) => m.email === proof.email)
        ?.paymentType,
      registered: booking.members.some((m) => m.email === proof.email),
    });
  } catch (error) {
    return fail(error);
  }
}
const emailSchema = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((v) => v.toLowerCase());
async function handlePost(req: Request, context: Context) {
  try {
    sameOrigin(req);
    const state = await readState();
    const raw = (await context.params).token;
    const booking = findBooking(state, raw);
    const body = await req.json();
    if (body.action === "bank") {
      saveBankDetails(state, bankProof(state, booking, String(body.request)), body.details);
      await writeState(state);
      return json({ ok: true });
    }
    if (bookingRegistrationExpired(booking)) throw registrationExpired();
    if (body.action === "verify") {
      if (bookingRegistrationClosed(booking))
        throw new RequestError(
          "This booking is approved. Contact the venue for a correction.",
          409,
        );
      const email = emailSchema.parse(body.email);
      const now = Date.now();
      const database = process.env.STAGEBOOK_STORAGE === "postgres";
      if (database) {
        const daily = (state.bookingMail ?? []).filter(mail =>
          mail.kind === "verification" && Date.parse(mail.createdAt) > now - 86_400_000);
        if (daily.length >= 120 || daily.filter(mail => mail.to === email).length >= 6)
          throw new RequestError("The verification email limit has been reached. Try later or contact the venue.", 429);
      }
      const recent = (state.bookingMail || []).filter(
        (m) =>
          m.kind === "verification" &&
          m.bookingId === booking.id &&
          Date.parse(m.createdAt) > now - 3600000,
      );
      const bookingLimit = Math.max(30, Math.min(300, booking.expectedMembers * 3));
      if (
        recent.length >= bookingLimit ||
        recent.filter((m) => m.to === email).length >= 3
      )
        throw new RequestError(
          "Please wait before requesting another verification email.",
          429,
        );
      const secret = token();
      state.bookingVerifications = (state.bookingVerifications || []).filter(
        (p) => Date.parse(p.expiresAt) > now,
      );
      state.bookingVerifications.push({
        id: crypto.randomUUID(),
        bookingId: booking.id,
        email,
        hash: hash(secret),
        expiresAt: new Date(now + 30 * 60000).toISOString(),
      });
      state.bookingMail ??= [];
      const verificationMailId = "verify:" + crypto.randomUUID();
      state.bookingMail.push({
        id: verificationMailId,
        bookingId: booking.id,
        kind: "verification",
        to: email,
        status: "pending",
        createdAt: new Date(now).toISOString(),
        subject: "Verify your email · " + booking.act,
        body:
          "Open this private link to enter or update your musician details for " +
          booking.act +
          " on " +
          booking.date +
          ".\n\n" + appOrigin() + "/b/" +
          bookingToken(bookingGuestId(booking)) +
          "?verify=" +
          secret +
          "\n\nThis link expires in 30 minutes. Please keep it private. Every musician must register before playing.",
      });
      await writeState(state);
      try {
        const result = await dispatchBookingMail(booking.id);
        const mail = result.state.bookingMail?.find(
          (m: { id: string }) => m.id === verificationMailId,
        );
        if (mail?.status === "failed" || mail?.status === "uncertain")
          return json({
            message:
              "Stagebook could not confirm your verification email. Try again shortly or contact the venue.",
          });
        if (mail?.status !== "sent")
          return json({
            message:
              "Your verification email is queued. If it does not arrive, contact the venue.",
          });
      } catch {
        return json({
          message:
            "Your verification email is queued. Contact the venue if it does not arrive.",
        });
      }
      return json({
        message:
          "Check your email and open the private verification link. It expires in 30 minutes.",
      });
    }
    const proof = body.verification
      ? verify(state, booking, String(body.verification))
      : null;
    // A picture changes nothing in the agreement, so it can also be added after the contracts are signed.
    if (body.action === "picture") {
      const contact = contactDetails(booking, raw, proof?.email);
      if (!contact.isContact) throw new RequestError("Only the booking contact can change the picture.", 403);
      if (!contact.canAddPicture) throw new RequestError("Save the show details first.", 409);
      const unused = await setBandPhoto(booking, body.data).catch((error) => {
        throw error instanceof BandPhotoError ? new RequestError(error.message) : error;
      });
      await writeState(state);
      await deleteBandPhotos([unused]).catch(() => undefined);
      return json({ ...publicDetails(state, booking), ...contactDetails(booking, raw, proof?.email, state) });
    }
    if (bookingRegistrationClosed(booking))
      throw new RequestError(
        "The lineup and agreement are approved. Contact the venue to request a change.",
        409,
      );
    if (body.action === "act") {
      if (!contactDetails(booking, raw, proof?.email).isContact)
        throw new RequestError(
          "Only the booking contact can change the act details.",
          403,
        );
      const contactPrivacyAcknowledgement = acknowledgePrivacy(
        body.privacyAcknowledged,
      );
      const performance = artistPerformanceSubmissionSchema.parse(
        booking.slot ? { ...(body.performance as object), ...booking.slot } : body.performance,
      );
      const expected = z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .parse(body.expectedMembers);
      if (expected < booking.members.length)
        throw new RequestError(
          "The member count is smaller than the registered lineup.",
        );
      const proposedFee = z
        .number()
        .int()
        .positive()
        .max(100000000)
        .parse(body.fee);
      const source = booking.sourceSignature && !booking.venueFeeAgreed
        ? JSON.parse(booking.sourceSignature)
        : null;
      const venueFee = booking.venueFeeAgreed ||
        (process.env.STAGEBOOK_STORAGE === "postgres" && booking.companyFirst && booking.fee > 0)
        ? booking.fee : source?.fee;
      Object.assign(booking, {
        contactPrivacyAcknowledgement,
        performance,
        expectedMembers: expected,
        fee: venueFee > 0 ? venueFee : proposedFee,
        promotion: body.promotion === undefined ? booking.promotion : z
          .object({
            bio: z.string().trim().max(4000).default(""),
            photoUrl: z
              .string()
              .trim()
              .max(1000)
              .regex(/^(https?:\/\/[^\s]+)?$/)
              .default(""),
            website: z
              .string()
              .trim()
              .max(1000)
              .regex(/^(https?:\/\/[^\s]+)?$/)
              .default(""),
          })
          .parse(body.promotion),
      });
    } else if (body.action === "register") {
      const privacyAcknowledgement = acknowledgePrivacy(
        body.privacyAcknowledged,
      );
      const candidate = musicianProfileSchema.parse(body.profile);
      // Musicians are paid by bank transfer only.
      const paymentType = z
        .literal("Bank transfer", { error: "Payments are made by bank transfer only." })
        .parse(candidate.preferredPaymentType ?? "Bank transfer");
      const candidateEmail = candidate.email.trim().toLowerCase();
      if (proof && candidate.email !== proof.email)
        throw new RequestError("Use your verified email address.", 403);
      // Without a private link only a new email may register, so a shared link can never
      // read or overwrite someone else's saved details.
      if (
        !proof &&
        (booking.members.some((m) => m.email.trim().toLowerCase() === candidateEmail) ||
          state.musicians.some((m) => !m.deletedAt && m.email.trim().toLowerCase() === candidateEmail))
      )
        throw new RequestError(
          "This email is already registered. Request your private link to review or update your details.",
          409,
        );
      const member = booking.members.find((m) => m.email === candidate.email);
      const existing = proof
        ? state.musicians.find(
            (m) => m.email.toLowerCase() === proof.email && !m.deletedAt && m.id !== member?.musicianId,
          ) || state.musicians.find((m) => m.id === member?.musicianId)
        : undefined;
      const savedMethod = existing?.preferredPaymentType || "Bank transfer";
      const input =
        existing?.sensitiveRef && savedMethod === paymentType
          ? candidate
          : musicianSchema.parse(body.profile);
      if (
        !member &&
        booking.members.length >=
          (booking.performance ? booking.expectedMembers : 100)
      )
        throw new RequestError(
          "The lineup is full. Ask the band contact to update the member count.",
          409,
        );
      if (needsCpr(input) && !input.cpr && !hasCpr(existing ?? {}))
        throw new RequestError("Enter your CPR number. The venue reports fees paid to you to SKAT.", 400);
      const at = new Date().toISOString();
      const profile = {
        ...existing,
        ...input,
        privacyAcknowledgement,
        deletedAt: undefined,
        id: existing?.id || crypto.randomUUID(),
        cpr: input.cpr || existing?.cpr || "",
        createdAt: existing?.createdAt || at,
        updatedAt: at,
      };
      if (existing)
        state.musicians[state.musicians.indexOf(existing)] = profile;
      else state.musicians.push(profile);
      const {
        registration,
        account,
        iban,
        phone,
        payee,
        cvr,
        mobilePayNumber,
      } = profile;
      const payout = {
        ...(process.env.STAGEBOOK_STORAGE === "postgres" && profile.cpr ? { cpr: profile.cpr } : {}),
        registration,
        account,
        iban,
        payee,
        cvr,
        mobilePayNumber,
      };
      const { name, email, address, band } = profile;
      const performer = { name, email, address, phone, band, cvr, payee };
      if (member)
        Object.assign(member, {
          performer,
          payout,
          sensitiveRef: profile.sensitiveRef,
          name: profile.name,
          musicianId: profile.id,
          privacyAcknowledgement,
          paymentType,
        });
      else
        booking.members.push({
          id: crypto.randomUUID(),
          musicianId: profile.id,
          privacyAcknowledgement,
          name: profile.name,
          email: profile.email,
          performer,
          payout,
          sensitiveRef: profile.sensitiveRef,
          paymentType,
        });
    } else throw new RequestError("Unknown booking action.");
    // Any material artist change invalidates a draft version before company approval.
    booking.version++;
    if (proof && body.action === "register")
      proof.usedAt = new Date().toISOString();
    const complete =
      booking.performance && booking.members.length === booking.expectedMembers;
    if (
      complete &&
      booking.artistFirst && !booking.companyFirst &&
      booking.fee &&
      venueSchema.safeParse(state.venue).success
    ) {
      issueBookingContracts(state, booking, booking, bookingSigningCredentials);
    } else if (
      complete &&
      (!booking.artistFirst || booking.companyFirst) &&
      !state.bookingMail?.some(
        (m) =>
          m.id ===
          "approval:" + booking.id + ":" + (booking.sourceVersion || 1),
      )
    ) {
      state.bookingMail ??= [];
      state.bookingMail.push({
        id: "approval:" + booking.id + ":" + (booking.sourceVersion || 1),
        sourceVersion: booking.sourceVersion || 1,
        bookingId: booking.id,
        kind: "approval",
        to: state.venue.email,
        status: "pending",
        createdAt: new Date().toISOString(),
        subject:
          "Booking ready for approval · " + booking.act + " · " + longDate(booking.date),
        body: "The musicians have completed the booking details. Review the lineup, schedule and fees, then approve and sign in Stagebook.\n\n" + appOrigin(),
      });
    }
    await writeState(state);
    try {
      await dispatchBookingMail(booking.id);
    } catch {
      /* The saved outbox is retried by booking automation. */
    }
    return json({
      ok: true,
      ...publicDetails(state, booking),
      ...contactDetails(booking, raw, body.action === "act" ? proof?.email : undefined, state),
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: Request, context: Context) {
  try {
    // Requesting a verification email sends mail from the venue's account, so it has
    // a tight per-client limit and refuses to run when the client cannot be identified.
    const action = await req.clone().json().then((body: { action?: unknown }) => body?.action, () => undefined);
    if (action === "verify") await limitPublic(req, "booking-verify", 6, 600, true);
    else if (action === "register" || action === "bank") await limitPublic(req, "booking-register", 12, 600);
    else if (action === "picture") await limitPublic(req, "booking-picture", 12, 3600, true);
    else await limitPublic(req, "booking-write", 30, 600);
  } catch (error) {
    return fail(error);
  }
  return withConflictRetry(req, (attempt) => handlePost(attempt, context));
}
