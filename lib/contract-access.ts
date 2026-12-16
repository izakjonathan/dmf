import { bookingRegistrationClosed, bookingSigningEligible } from "./bookings";
import type { Invite, Workspace } from "./model";
import { bookingTokenMatches, RequestError } from "./server";

/** A signed copy, opened with the private receipt link. The link works for one year. */
export function receiptContract(state: Workspace, token: string) {
  const contract =
    /^[a-f0-9]{64}$/.test(token) &&
    state.contracts?.find(
      (item) =>
        !item.retentionArchived &&
        (item.bookingId || (item.paymentId && item.offer.conditionsVersion)) &&
        item.offer.organizerSignedAt &&
        Date.parse(item.offer.organizerSignedAt) + 365 * 86400000 > Date.now() &&
        bookingTokenMatches("receipt:" + item.id, token, item.linkKeyVersion),
    );
  if (!contract) throw new RequestError("This receipt link has expired. Ask the venue for a copy.", 404);
  return contract;
}

/** Refuses an agreement that was replaced, cancelled or not released to the musician yet. */
export function assertCurrentAgreement(state: Workspace, invite: Invite) {
  if (!invite.bookingId) return;
  const booking = state.bookings?.find((item) => item.id === invite.bookingId);
  if (
    !booking ||
    booking.cancelled ||
    booking.sourceError ||
    booking.version !== invite.bookingVersion ||
    !bookingRegistrationClosed(booking)
  )
    throw new RequestError("This agreement was replaced or cancelled. Contact the venue for the current version.", 409);
  if (!bookingSigningEligible(booking, invite.memberId))
    throw new RequestError("This contract is not open for signing. Contact the venue if you expected to sign it.", 409);
}
