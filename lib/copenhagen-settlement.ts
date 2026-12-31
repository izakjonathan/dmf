import { createHash } from "node:crypto";
import { z } from "zod";
import { isIsoDate } from "./civil-date.ts";
import type { Booking } from "./bookings.ts";
import { bandKey, tariff } from "./basics.ts";
import type { Workspace } from "./model.ts";

export const settlementYear = z.string().regex(/^20\d{2}$/, "Choose a reporting year.");
export const settlementPeriod = z.enum(["first-half", "annual"]);
export type SettlementPeriod = z.infer<typeof settlementPeriod>;

const money = z.number().safe().int().min(0).max(99_999_999_999);
const clips = z.number().finite().min(0).max(100_000).refine(
  value => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
  "Use up to two decimal places for clips.",
);
const answer = z.enum(["Ja", "Nej"]).nullable();
const detail = z.string().trim().min(1).max(240);
export const caseDetails = z.object({
  year: settlementYear,
  caseNumber: z.string().trim().min(1, "Enter the case number from the award letter.").max(100),
  venueName: detail,
  projectLead: z.string().trim().max(240),
  grantPaidMinor: money.nullable(),
  overpaymentMinor: money.nullable(),
  genderClips: z.object({ men: clips.nullable(), women: clips.nullable(), nonBinary: clips.nullable() }),
  declarations: z.object({ selfPaid: answer, tariff: answer, chargedAdmission: answer }),
});

export const concertDetails = z.object({
  usedClips: clips,
  extraordinary: z.boolean(),
  concertVenue: z.string().trim().max(240).optional(),
  ticketPriceMinor: money,
  entranceIncomeMinor: money,
  paidHonorariaMinor: money.positive("Enter the verified honoraria paid."),
  /** Which performing musicians the clips were used for; needed when not every musician got one. */
  clipMemberIds: z.array(z.string().min(1).max(128)).max(100).optional(),
  confirmed: z.literal(true),
});

export type GenderTotals = { men: number; women: number; nonBinary: number; notStated: number; unassigned: number };
type Performer = { memberId: string; name: string; gender: string };

/** Clips per self-reported gender. Musicians who chose "Prefer not to say" or didn't answer count as not stated. */
export function clipGenderTotals(reviews: readonly { usedClips: number; clipMemberIds?: string[]; performers: Performer[] }[]): GenderTotals {
  const totals: GenderTotals = { men: 0, women: 0, nonBinary: 0, notStated: 0, unassigned: 0 };
  for (const review of reviews) {
    if (review.usedClips <= 0) continue;
    const chosen = review.clipMemberIds ?? (review.usedClips === review.performers.length ? review.performers.map(p => p.memberId) : null);
    if (!chosen) { totals.unassigned += review.usedClips; continue; }
    for (const id of chosen) {
      const gender = review.performers.find(p => p.memberId === id)?.gender;
      if (gender === "Man") totals.men++;
      else if (gender === "Woman") totals.women++;
      else if (gender === "Non-binary") totals.nonBinary++;
      else totals.notStated++;
    }
  }
  return totals;
}

type ConcertReview = Omit<z.infer<typeof concertDetails>, "confirmed"> & { performedOn: string; source: string; reviewedAt: string };
export type CopenhagenCase = z.infer<typeof caseDetails> & { id: string; concerts: Record<string, ConcertReview> };

export class SettlementError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function ticketAmount(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const normalized = String(value).trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const minor = Math.round(Number(normalized) * 100);
  return money.safeParse(minor).success ? minor : null;
}

function sourceConcert(state: Workspace, booking: Booking) {
  const members = booking.members.filter(member => member.attendance === "played" && !member.exceptionResolution);
  const links = state.payments.filter(payment => payment.bookingId === booking.id && !payment.voidReason);
  const paidMembers = members.filter(member => links.some(payment =>
    payment.kind === "Payment" && payment.id === member.paymentId && payment.memberId === member.id &&
    payment.musicianId === member.musicianId && isIsoDate(payment.paidOn) && Number.isSafeInteger(payment.amount) && payment.amount > 0,
  )).length;
  const legacyRefunds = state.payments.filter(payment => payment.kind === "Refund" && !payment.voidReason &&
    !payment.originalPaymentId && !payment.bookingId && payment.performedOn === booking.date &&
    bandKey(payment.band) === bandKey(booking.act) && members.some(member => member.musicianId === payment.musicianId));
  const total = links.reduce((sum, payment) => sum + (payment.kind === "Refund" ? -payment.amount : payment.amount), 0);
  const paymentsMatch = new Set(links.map(payment => payment.id)).size === links.length &&
    links.every(payment => (payment.kind === "Payment" || payment.kind === "Refund") &&
      members.some(member => member.id === payment.memberId && member.musicianId === payment.musicianId &&
        (payment.kind === "Refund" || payment.id === member.paymentId)) &&
      isIsoDate(payment.paidOn) && Number.isSafeInteger(payment.amount) && payment.amount > 0);
  const blocked = !booking.confirmedAt || !members.length || booking.cancelled || booking.retentionArchived ||
    booking.sourceError || /^\s*\[test\]/i.test(booking.act);
  const values = {
    id: booking.id,
    act: booking.act,
    date: booking.date,
    musicians: members.length,
    paidMusicians: paidMembers,
    paidHonorariaMinor: paymentsMatch && paidMembers === members.length && total > 0 && money.safeParse(total).success ? total : null,
    ticketPriceMinor: ticketAmount(booking.operations?.ticketPrice),
    entranceIncomeMinor: ticketAmount(booking.operations?.entranceIncome),
    eligible: !blocked,
  };
  const people = new Map(state.musicians.map(person => [person.id, person]));
  return {
    ...values,
    // Not part of the source hash: a musician updating their gender must not invalidate the amounts review.
    performers: members.map(member => ({ memberId: member.id, name: member.name, gender: people.get(member.musicianId)?.gender ?? "" })),
    // Also outside the hash: a hint for the "minimum tariff" declaration, not a reviewed amount.
    belowTariff: belowTariff(booking, members, links),
    unlinkedRefunds: legacyRefunds.length,
    source: createHash("sha256").update(JSON.stringify([
      values,
      members.map(member => [member.id, member.musicianId, member.paymentId]),
      links.map(payment => [payment.id, payment.memberId, payment.musicianId, payment.paidOn, payment.kind, payment.amount]),
      ...(legacyRefunds.length ? [legacyRefunds.map(payment => payment.id)] : []),
    ])).digest("hex"),
  };
}

/** Names of musicians whose net linked payment is below DMF's minimum tariff for the concert date. */
function belowTariff(booking: Booking, members: Booking["members"], links: Workspace["payments"]) {
  const minimum = tariff(booking.date);
  if (!minimum) return [];
  return members.filter(member => {
    const paid = links.filter(payment => payment.memberId === member.id &&
      (payment.id === member.paymentId || (payment.kind === "Refund" && payment.originalPaymentId === member.paymentId)))
      .reduce((sum, payment) => sum + (payment.kind === "Refund" ? -payment.amount : payment.amount), 0);
    return paid > 0 && paid < minimum;
  }).map(member => member.name);
}

function caseRows(state: Workspace, year: string, grant?: CopenhagenCase) {
  const rows = new Map<string, ReturnType<typeof sourceConcert>>();
  for (const booking of state.bookings ?? []) {
    if ((!isIsoDate(booking.date) || !booking.date.startsWith(year + "-")) && !grant?.concerts[booking.id]) continue;
    if (!booking.confirmedAt && !grant?.concerts[booking.id]) continue;
    const source = sourceConcert(state, booking);
    if (source.eligible || grant?.concerts[booking.id]) {
      if (rows.has(booking.id)) throw new SettlementError("The booking register contains duplicate concert IDs.", 409);
      rows.set(booking.id, source);
    }
  }
  return rows;
}

export function settlementView(state: Workspace, year: string, caseId?: string) {
  const cases = (state.copenhagenCases ?? []).filter(grant => grant.year === year);
  const grant = caseId ? cases.find(item => item.id === caseId) : cases[0];
  if (caseId && !grant) throw new SettlementError("The grant case was not found for this year.", 404);
  const rows = caseRows(state, year, grant);
  return {
    revision: state.revision,
    year,
    venueName: state.venue.legalName || state.venue.name,
    cases: cases.map(({ id, caseNumber }) => ({ id, caseNumber })),
    grant: grant ? { ...grant, concerts: undefined } : null,
    concerts: [...rows.values()].map(({ source, ...row }) => {
      const review = grant?.concerts[row.id];
      const otherCase = cases.find(item => item.id !== grant?.id && item.concerts[row.id]);
      if (!review) return { ...row, review: null, stale: false, otherCase: otherCase?.caseNumber };
      const { source: reviewedSource, ...details } = review;
      return { ...row, review: details, stale: !row.eligible || reviewedSource !== source, otherCase: otherCase?.caseNumber };
    }).sort((a, b) => a.date.localeCompare(b.date) || a.act.localeCompare(b.act)),
    missingReviews: Object.keys(grant?.concerts ?? {}).filter(id => !rows.has(id)),
    genderTotals: grant ? reviewedGender(grant, rows) : null,
  };
}

function reviewedGender(grant: CopenhagenCase, rows: Map<string, ReturnType<typeof sourceConcert>>) {
  return clipGenderTotals(Object.entries(grant.concerts).flatMap(([id, review]) => {
    const row = rows.get(id);
    return row ? [{ usedClips: review.usedClips, clipMemberIds: review.clipMemberIds, performers: row.performers }] : [];
  }));
}

/** The case's gender breakdown: typed totals win; empty fields come from the musicians' own answers. */
export function caseGenderClips(grant: CopenhagenCase, totals: GenderTotals) {
  return {
    men: grant.genderClips.men ?? totals.men,
    women: grant.genderClips.women ?? totals.women,
    nonBinary: grant.genderClips.nonBinary ?? totals.nonBinary,
  };
}

export function saveCopenhagenCase(state: Workspace, details: z.infer<typeof caseDetails>, id?: string) {
  if (details.overpaymentMinor !== null && details.grantPaidMinor !== null && details.overpaymentMinor > details.grantPaidMinor)
    throw new SettlementError("The overpayment cannot exceed the grant paid.");
  state.copenhagenCases ??= [];
  const existing = id && state.copenhagenCases.find(item => item.id === id && item.year === details.year);
  if (id && !existing) throw new SettlementError("The grant case was not found.", 404);
  if (state.copenhagenCases.some(item => item.id !== id && item.year === details.year &&
    item.caseNumber.toLowerCase() === details.caseNumber.toLowerCase()))
    throw new SettlementError("This case number is already registered for the reporting year.", 409);
  if (existing) {
    Object.assign(existing, details);
    return existing.id;
  }
  const created = { ...details, id: crypto.randomUUID(), concerts: {} };
  state.copenhagenCases.push(created);
  return created.id;
}

export function saveCopenhagenConcert(state: Workspace, grant: CopenhagenCase, bookingId: string, details: z.infer<typeof concertDetails>) {
  const concert = caseRows(state, grant.year, grant).get(bookingId);
  if (!concert?.eligible || !concert.date.startsWith(grant.year + "-") || !isIsoDate(concert.date))
    throw new SettlementError("Choose a confirmed concert from this grant year.", 409);
  if (state.copenhagenCases?.some(item => item.id !== grant.id && item.year === grant.year && item.concerts[bookingId]))
    throw new SettlementError("This concert is already assigned to another Copenhagen grant case.", 409);
  if (concert.unlinkedRefunds)
    throw new SettlementError("Link the refund to its original payment in Payment history before reviewing this concert.", 409);
  if (details.usedClips > concert.musicians)
    throw new SettlementError("Copenhagen allows at most one clip per performing musician.");
  if (details.clipMemberIds) {
    const ids = new Set(details.clipMemberIds);
    if (ids.size !== details.clipMemberIds.length || details.clipMemberIds.some(id => !concert.performers.some(p => p.memberId === id)))
      throw new SettlementError("Choose the clip musicians from those who performed.");
    if (ids.size !== details.usedClips)
      throw new SettlementError(`Choose ${details.usedClips} ${details.usedClips === 1 ? "musician" : "musicians"} who received a clip.`);
  }
  if (!details.usedClips && (!details.extraordinary || concert.date.slice(5, 7) >= "07"))
    throw new SettlementError("Enter used clips or mark extraordinary funding for a first-half concert.");
  const { confirmed: _confirmed, ...fields } = details;
  grant.concerts[bookingId] = { ...fields, performedOn: concert.date, source: concert.source, reviewedAt: new Date().toISOString() };
}

export function copenhagenWorkbookData(state: Workspace, grant: CopenhagenCase, period: SettlementPeriod) {
  const source = caseRows(state, grant.year, grant);
  const concerts = Object.entries(grant.concerts).flatMap(([bookingId, review]) => {
    const row = source.get(bookingId);
    if (period === "annual" && review.usedClips === 0) return [];
    if (!row || !isIsoDate(row.date) || !row.date.startsWith(grant.year + "-"))
      throw new SettlementError("Review or remove concerts that are no longer in this case's reporting year.", 409);
    if (period === "first-half" && row.date.slice(5, 7) >= "07" && review.performedOn.slice(5, 7) >= "07") return [];
    if (row.unlinkedRefunds)
      throw new SettlementError("Link the refund to its original payment in Payment history before downloading.", 409);
    if (!row.eligible || row.source !== review.source)
      throw new SettlementError("One or more included concerts changed. Review those records again before downloading.", 409);
    return [{
      date: row.date, act: row.act, venue: review.concertVenue || grant.venueName, musicians: row.musicians, usedClips: review.usedClips,
      ticketPriceMinor: review.ticketPriceMinor, entranceIncomeMinor: review.entranceIncomeMinor,
      paidHonorariaMinor: review.paidHonorariaMinor,
    }];
  }).sort((a, b) => a.date.localeCompare(b.date) || a.act.localeCompare(b.act));
  if (!concerts.length) throw new SettlementError("Review at least one eligible concert for this workbook.");
  if (period === "annual") {
    const used = concerts.reduce((sum, item) => sum + Math.round(item.usedClips * 100), 0);
    const genderClips = caseGenderClips(grant, reviewedGender(grant, source));
    const assigned = Object.values(genderClips).reduce<number>((sum, value) => sum + Math.round(value * 100), 0);
    if (assigned > used) throw new SettlementError("The gender breakdown exceeds the number of clips used.");
    if (grant.declarations.chargedAdmission === "Ja" && concerts.some(row => row.ticketPriceMinor === 0))
      throw new SettlementError("A concert has free entry. Check the ticket price and the admission declaration.");
    return { grant: { ...grant, genderClips }, period, concerts };
  }
  return { grant, period, concerts };
}
