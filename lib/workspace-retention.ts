import type { Musician, Workspace } from "./model.ts";

export function workspaceRetentionPlan(state: Workspace, cutoffYear: number) {
  const profiles = new Map(state.musicians.map(person => [person.id, person]));
  function family(person?: Musician) {
    const seen = new Set<string>();
    while (person?.mergedInto && profiles.has(person.mergedInto) && !seen.has(person.id)) {
      seen.add(person.id);
      person = profiles.get(person.mergedInto);
    }
    return person?.email.trim().toLowerCase() || person?.id || "";
  }
  const latest = new Map<string, number>();
  const emailKey = (email?: string) => email?.trim().toLowerCase() || "";
  function update(key: string, date?: string) {
    if (key && date && /^\d{4}-\d{2}-\d{2}/.test(date))
      latest.set(key, Math.max(latest.get(key) ?? 0, Number(date.slice(0, 4))));
  }
  for (const booking of state.bookings ?? []) {
    update(emailKey(booking.contactEmail), booking.date);
    for (const member of booking.members) {
      update(family(profiles.get(member.musicianId)), booking.date);
      update(emailKey(member.email), booking.date);
    }
  }
  for (const payment of state.payments) {
    const key = family(profiles.get(payment.musicianId));
    update(key, payment.performedOn);
    update(key, payment.paidOn);
  }
  for (const contract of state.contracts ?? []) update(family(profiles.get(contract.musicianId)), contract.offer.performanceDate);
  for (const invite of state.invites) if (invite.musicianId)
    update(family(profiles.get(invite.musicianId)), invite.offer?.performanceDate);
  for (const profile of state.musicians) {
    const key = family(profile);
    if (!latest.has(key)) update(key, profile.createdAt);
  }

  const expired = (key: string) => latest.has(key) && latest.get(key)! < cutoffYear;
  const eligible = state.musicians.filter(profile => !profile.retainedAnonymouslyAt && expired(family(profile)) &&
    (!latest.has(emailKey(profile.email)) || expired(emailKey(profile.email))));
  const candidateFamilies = new Set(eligible.map(family));
  const held = new Set<string>();
  const pendingPayments = new Set(state.paymentReporting?.batches.flatMap(batch =>
    !batch.discardedAt && !batch.receipt ? batch.paymentIds : []));
  for (const payment of state.payments)
    if (pendingPayments.has(payment.id)) held.add(family(profiles.get(payment.musicianId)));
  for (const booking of state.bookings ?? []) {
    if (booking.cancelled || !booking.members.some(member => !member.exceptionResolution && !member.paymentId &&
        !candidateFamilies.has(family(profiles.get(member.musicianId))))) continue;
    for (const member of booking.members) held.add(family(profiles.get(member.musicianId)));
    held.add(emailKey(booking.contactEmail));
  }
  const retired = eligible.filter(profile => !held.has(family(profile)) && !held.has(emailKey(profile.email)));
  const ids = new Set(retired.map(profile => profile.id));
  const emails = new Set(retired.map(profile => emailKey(profile.email)).filter(Boolean));
  const bookings = (state.bookings ?? []).filter(booking =>
    emails.has(emailKey(booking.contactEmail)) || booking.members.some(member => ids.has(member.musicianId)));
  const contacts = new Set(bookings.filter(booking => emails.has(emailKey(booking.contactEmail))).map(booking => booking.id));
  const members = new Set(bookings.flatMap(booking => booking.members.filter(member => ids.has(member.musicianId)).map(member => member.id)));
  const contracts = new Set((state.contracts ?? []).filter(contract => ids.has(contract.musicianId)).map(contract => contract.id));
  const mail = new Set((state.bookingMail ?? []).filter(entry =>
    (entry.memberId && members.has(entry.memberId)) || emails.has(emailKey(entry.to)) ||
    (contacts.has(entry.bookingId) && !entry.memberId)).map(entry => entry.id));
  return {
    ids, emails, contacts, members, contracts, bookings: new Set(bookings.map(booking => booking.id)), mail,
    counts: {
      musicians: ids.size, bookings: bookings.length, members: members.size, contracts: contracts.size,
      payments: state.payments.filter(payment => ids.has(payment.musicianId)).length,
      emails: mail.size, deferred: eligible.length - retired.length,
    },
  };
}

export function anonymizeWorkspace(state: Workspace, plan: ReturnType<typeof workspaceRetentionPlan>, at: string) {
  const label = "Anonymised musician";
  const names = new Set(state.musicians.filter(profile => plan.ids.has(profile.id)).map(profile => profile.name.trim().toLowerCase()).filter(Boolean));
  const cleanAct = (act?: string) => act && names.has(act.trim().toLowerCase()) ? "Anonymised act" : act;
  for (const profile of state.musicians) {
    if (!plan.ids.has(profile.id)) continue;
    Object.assign(profile, { name: label, email: "", phone: "", address: "", band: "", cpr: "", cvr: "",
      registration: "", account: "", iban: "", retainedAnonymouslyAt: at, deletedAt: at, updatedAt: at });
    delete profile.mobilePayNumber;
    delete profile.sensitiveRef;
    delete profile.performance;
    delete profile.privacyAcknowledgement;
  }
  for (const booking of state.bookings ?? []) {
    if (!plan.bookings.has(booking.id)) continue;
    for (const member of booking.members) {
      if (!plan.members.has(member.id)) continue;
      member.name = label;
      member.email = "";
      delete member.payout;
      delete member.performer;
      delete member.sensitiveRef;
      delete member.privacyAcknowledgement;
      delete member.exceptionResolution;
    }
    booking.act = cleanAct(booking.act) ?? "";
    booking.retentionArchived = true;
    delete booking.sourceSignature;
    delete booking.promotion;
    delete booking.photo;
    delete booking.photoFocus;
    delete booking.attendanceNote;
    delete booking.correction;
    delete booking.changes;
    delete booking.approvedBy;
    if (booking.performance) {
      booking.performance.requests = "";
      booking.performance.technicalNotes = "";
    }
    if (plan.contacts.has(booking.id)) {
      booking.contactEmail = "";
      booking.contactName = "";
      booking.contactPhone = "";
      delete booking.contactPrivacyAcknowledgement;
    }
  }
  for (const payment of state.payments) {
    if (!plan.ids.has(payment.musicianId)) continue;
    payment.name = label;
    payment.band = cleanAct(payment.band) ?? "";
    payment.notes = "";
    payment.reference = "";
    if (payment.voidReason) payment.voidReason = "Voided";
  }
  for (const contract of state.contracts ?? []) {
    if (!plan.contracts.has(contract.id)) continue;
    contract.performer = { name: label, email: "", phone: "", address: "", band: "", cvr: "", payee: contract.performer.payee };
    contract.performerSigner = "";
    contract.retentionArchived = true;
    Object.assign(contract.offer, { performerEmail: "", organizerSigner: "", specialTerms: "", requests: "",
      bookingAct: cleanAct(contract.offer.bookingAct) });
  }
  state.invites = state.invites.filter(invite => !(invite.musicianId && plan.ids.has(invite.musicianId)) &&
    !plan.contracts.has(invite.id) && !(invite.memberId && plan.members.has(invite.memberId)) &&
    !plan.emails.has(invite.offer?.performerEmail.trim().toLowerCase() ?? ""));
  if (state.bookingMail) state.bookingMail = state.bookingMail.filter(entry => !plan.mail.has(entry.id));
  if (state.bookingVerifications) state.bookingVerifications = state.bookingVerifications.filter(verification =>
    !plan.emails.has(verification.email.trim().toLowerCase()));
  return state;
}
