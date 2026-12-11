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
  }
  const musicians = index(previous.musicians);
  for (const profile of next.musicians) {
    if (profile.privacyAcknowledgement?.acknowledgedAt &&
        profile.privacyAcknowledgement.acknowledgedAt !== musicians.get(profile.id)?.privacyAcknowledgement?.acknowledgedAt)
      add("musician_submitted", "musician", undefined, profile.id);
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
  for (const payment of next.payments)
    if (!payments.has(payment.id)) add("payment_recorded", "admin", payment.bookingId, payment.musicianId);
  return events;
}
