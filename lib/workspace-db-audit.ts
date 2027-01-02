import { backgroundSlots } from "./background-choice.ts";
import type { Workspace } from "./model.ts";

export function workspaceAuditChanges(previous: Workspace, next: Workspace) {
  const events: { action: string; actor: string; booking_id?: string; musician_id?: string }[] = [];
  const add = (action: string, actor: string, bookingId?: string, musicianId?: string) =>
    events.push({ action, actor, booking_id: bookingId, musician_id: musicianId });
  const index = <T extends { id: string }>(entities?: T[]) => new Map(entities?.map(entity => [entity.id, entity]));
  const bookings = index(previous.bookings);
  for (const booking of next.bookings ?? []) {
    const before = bookings.get(booking.id);
    if (!before) add("booking_created", "admin", booking.id);
    if (booking.contactPrivacyAcknowledgement?.acknowledgedAt &&
        booking.contactPrivacyAcknowledgement.acknowledgedAt !== before?.contactPrivacyAcknowledgement?.acknowledgedAt)
      add("contact_submitted", "contact", booking.id);
    if (booking.approvedVersion === booking.version && before?.approvedVersion !== booking.version)
      add("venue_signed", "admin", booking.id);
    if (booking.confirmedAt && booking.confirmedAt !== before?.confirmedAt)
      add("attendance_recorded", "admin", booking.id);
    if (before && booking.cancelled && !before.cancelled) add("booking_cancelled", "admin", booking.id);
  }
  const musicians = index(previous.musicians);
  // A merge also touches the profile that stays; the merge itself is the event.
  const mergedNow = new Set(next.musicians
    .filter(profile => profile.mergedInto && !musicians.get(profile.id)?.mergedInto).map(profile => profile.mergedInto));
  for (const profile of next.musicians) {
    const before = musicians.get(profile.id);
    if (profile.privacyAcknowledgement?.acknowledgedAt &&
        profile.privacyAcknowledgement.acknowledgedAt !== before?.privacyAcknowledgement?.acknowledgedAt)
      add("musician_submitted", "musician", undefined, profile.id);
    else if (before && profile.bankUpdatedAt && profile.bankUpdatedAt !== before.bankUpdatedAt)
      add("musician_submitted", "musician", undefined, profile.id);
    else if (before && profile.updatedAt !== before.updatedAt && !mergedNow.has(profile.id))
      add(profile.mergedInto && !before.mergedInto ? "musicians_merged"
        : profile.deletedAt && !before.deletedAt ? "musician_deleted"
        : !profile.deletedAt && before.deletedAt ? "musician_restored" : "musician_changed", "admin", undefined, profile.id);
  }
  const invites = index(previous.invites);
  for (const invite of next.invites)
    if (invite.offer && !invites.has(invite.id)) add("contract_issued", "admin", invite.bookingId, invite.musicianId);
  const contracts = index(previous.contracts);
  for (const contract of next.contracts ?? []) {
    const before = contracts.get(contract.id);
    if (!before) add("musician_signed", "musician", contract.bookingId, contract.musicianId);
    if (before && !before.offer.organizerSignedAt && contract.offer.organizerSignedAt && !contract.bookingId)
      add("venue_signed", "admin", undefined, contract.musicianId);
  }
  const payments = index(previous.payments);
  for (const payment of next.payments) {
    const before = payments.get(payment.id);
    if (!before) add("payment_recorded", "admin", payment.bookingId, payment.musicianId);
    else if (payment.voidReason && !before.voidReason) add("payment_voided", "admin", payment.bookingId, payment.musicianId);
  }
  const venueKeys = new Set([...Object.keys(previous.venue), ...Object.keys(next.venue)]) as Set<keyof Workspace["venue"]>;
  if ([...venueKeys].some(key => JSON.stringify(previous.venue[key] ?? "") !== JSON.stringify(next.venue[key] ?? "")) ||
      backgroundSlots.some(slot => previous.backgrounds?.[slot] !== next.backgrounds?.[slot]))
    add("venue_changed", "admin");
  if (previous.auth && next.auth && previous.auth.passwordHash !== next.auth.passwordHash) add("password_changed", "admin");
  return events;
}
