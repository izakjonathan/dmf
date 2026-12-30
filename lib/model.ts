import type { BarSales } from "./night-result.ts";
import type { CopenhagenCase } from "./copenhagen-settlement.ts";
import type { PaymentReporting } from "./payment-reporting.ts";
import { copenhagenDateTime, isIsoDate, isoDatePattern } from "./civil-date.ts";
import type { Booking, BookingMail, BookingVerification } from "./bookings.ts";
import { z } from "zod";
import type { PrivacyAcknowledgement } from "./privacy.ts";
import { reportingMonths } from "./reporting-deadlines.ts";
import { venueConditionsVersion, venueTemplate } from "./contract-conditions.ts";

const text = z.string().trim().max(300);
const email = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);
export const date = z
  .string()
  .regex(isoDatePattern)
  .refine(isIsoDate, "Choose a valid date.");
export const venueSchema = z.object({
  name: text.min(1),
  legalName: text.min(1),
  address: text.min(5),
  cvr: z.string().regex(/^\d{8}$/, "Enter an eight-digit CVR."),
  email,
  phone: text,
  reference: text,
  collectCpr: z.boolean(),
  /** SE number registered for eIndkomst reporting; empty means the CVR is used. */
  seNumber: z.string().trim().regex(/^(\d{8})?$/, "Enter the eight-digit SE number, or leave it empty.").optional(),
});
export function validCprFormat(cpr: string) {
  const clean = cpr.replace(/[ -]/g, "");
  if (!/^\d{10}$/.test(clean)) return false;
  const day = Number(clean.slice(0, 2)), month = Number(clean.slice(2, 4));
  return day >= 1 && day <= 31 && month >= 1 && month <= 12;
}
/** Danish tax rules: a fee paid to a person living in Denmark is reported on their CPR number. */
export function needsCpr(person: { payee?: string; residence?: string }) {
  return person.payee !== "Business" && person.residence !== "Abroad";
}
export function hasCpr(person: { cpr?: string; cprOnFile?: boolean }) {
  return Boolean(person.cprOnFile || person.cpr);
}
export function validIban(iban: string) {
  if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  let remainder = 0;
  for (const character of iban.slice(4) + iban.slice(0, 4)) {
    const code = character.charCodeAt(0);
    remainder =
      code >= 65
        ? (remainder * 100 + code - 55) % 97
        : (remainder * 10 + code - 48) % 97;
  }
  return remainder === 1;
}

const clock = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid time.");
export const artistPerformanceSchema = z
  .object({
    start: clock,
    end: clock,
    genre: text.optional(),
    technicalNotes: z.string().trim().max(1000).optional(),
    sets: z.coerce.number().int().min(1).max(30),
    minutesPerSet: z.coerce.number().int().min(1).max(720),
    requests: z.string().trim().max(2000).default(""),
  })
  .refine(
    (value) => value.start !== value.end,
    "Enter different start and end times.",
  )
  .refine((value) => {
    const minutes = (clock: string) =>
      Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
    const slot = (minutes(value.end) - minutes(value.start) + 1440) % 1440;
    return (
      value.start === value.end || value.sets * value.minutesPerSet <= slot
    );
  }, "The sets must fit between the start and end times.");
export const artistPerformanceSubmissionSchema = artistPerformanceSchema;
export function contractPerformance(artist: ArtistPerformance) {
  return {
    start: artist.start,
    end: artist.end,
    sets: artist.sets,
    minutesPerSet: artist.minutesPerSet,
    genre: artist.genre || undefined,
    requests: artist.requests,
  };
}
export type ArtistPerformance = z.infer<typeof artistPerformanceSchema>;

const musicianFields = z.object({
  name: text.min(2),
  email,
  phone: text,
  address: text.min(5),
  band: text,
  payee: z.enum(["Individual", "Business"]),
  preferredPaymentType: z
    .enum(["Cash", "Bank transfer", "Mobilepay"])
    .optional(),
  cvr: z.string().regex(/^(\d{8})?$/),
  cpr: z.string().regex(/^(\d{6}-?\d{4})?$/, "Enter the 10-digit CPR number."),
  // Tax reporting: a business is a sole trader (reported on its CVR) or a company (invoices, not reported);
  // someone living abroad has no Danish CPR and is reviewed by the accountant.
  businessType: z.preprocess(blankToUndefined, z.enum(["Sole trader", "Company"]).optional()),
  // A sole trader without Danish VAT is reported as B-income on the CVR; with VAT it invoices and is not reported.
  vatRegistered: z.preprocess(blankToUndefined, z.enum(["Yes", "No"]).optional()),
  residence: z.preprocess(blankToUndefined, z.enum(["Denmark", "Abroad"]).optional()),
  country: z.string().trim().max(100).optional(),
  gender: z.preprocess(blankToUndefined, z.enum(["Woman", "Man", "Non-binary", "Prefer not to say"]).optional()),
  mobilePayNumber: z.string().trim().default(""),
  registration: z.string().default(""),
  account: z.string().default(""),
  iban: z
    .string()
    .max(100)
    .default("")
    .transform((value) => value.replace(/\s+/g, "").toUpperCase()),
});

function withPaymentValidation(allowSaved: boolean) {
  return musicianFields.superRefine((value, ctx) => {
    function issue(path: string, message: string) {
      ctx.addIssue({ code: "custom", path: [path], message });
    }
    if (value.payee === "Business" && !value.cvr)
      issue("cvr", "Enter the business CVR.");
    if (value.payee === "Business" && !value.businessType)
      issue("businessType", "Choose whether the business is a sole trader or a company.");
    if (value.residence === "Abroad" && (value.country ?? "").length < 2)
      issue("country", "Enter the country you live in.");
    // Musicians are paid by bank transfer only. Older profiles may still say Cash or MobilePay.
    if (value.preferredPaymentType && value.preferredPaymentType !== "Bank transfer")
      issue("preferredPaymentType", "Payments are made by bank transfer only.");
    if (value.cpr && !validCprFormat(value.cpr))
      issue("cpr", "Enter a valid 10-digit CPR number (ddmmyy-xxxx).");
    if (
      value.preferredPaymentType === "Mobilepay" &&
      !(allowSaved && !value.mobilePayNumber) &&
      (!/^\+?[\d() .-]+$/.test(value.mobilePayNumber) ||
        !/^\d{8,15}$/.test(value.mobilePayNumber.replace(/\D/g, "")))
    )
      issue("mobilePayNumber", "Enter a valid MobilePay phone number.");
    if (
      (allowSaved ||
        value.preferredPaymentType === "Cash" ||
        value.preferredPaymentType === "Mobilepay") &&
      !value.iban &&
      !value.registration &&
      !value.account
    )
      return;
    if (value.iban) {
      if (!validIban(value.iban)) issue("iban", "Enter a valid IBAN.");
      if (value.registration || value.account)
        issue("iban", "Choose either IBAN or Danish bank details.");
      return;
    }
    if (!/^\d{4}$/.test(value.registration))
      issue("registration", "Enter the four-digit bank registration number.");
    if (!/^\d{6,10}$/.test(value.account))
      issue("account", "Enter a bank account number with 6–10 digits.");
  });
}
export const musicianSchema = withPaymentValidation(false);
export const musicianProfileSchema = withPaymentValidation(true);

/** The DMF contract is no longer used for new agreements. Contracts signed on it keep its terms. */
export const dmfTemplate = {
  version: "dmf-standardkontrakt-red-2019",
  url: "https://dmf.dk/sites/default/files/paragraph/field_files/Standardkontrakt%20R%C3%98D.pdf",
} as const;

export const dmfConditionsVersion = "dmf-red-2019-en-1";
export const originalDmfPdf = "/legal/DMF_Standardkontrakt.pdf";

const accepted = z.literal("on", {
  message: "Confirm that you agree to the contract.",
});
export const paymentContractSchema = z
  .object({
    start: clock.optional(),
    end: clock.optional(),
    getIn: z.union([clock, z.literal("")]).optional(),
    soundcheck: z.union([clock, z.literal("")]).optional(),
    sets: z.coerce.number().int().min(1).max(30).optional(),
    minutesPerSet: z.coerce.number().int().min(1).max(720).optional(),
    returnBy: date,
    specialTerms: z.string().trim().max(2000).default(""),
    organizerSigner: text.min(2, "Enter the organizer signer’s full name."),
    accepted,
  })
  .refine(
    (value) => !value.start || !value.end || value.start !== value.end,
    "Enter different start and end times.",
  );

export const performerSignatureSchema = z.object({
  name: text.min(2, "Enter your full name to sign."),
  accepted,
  version: z.enum([venueTemplate.version, dmfTemplate.version]),
});

/** The typed signature must be the name on the contract. Capitals and extra spaces do not matter. */
export function signsAs(typed: string, name: string) {
  const plain = (value: string) => value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("da");
  return plain(typed) === plain(name);
}
export const signatureNameError = (name: string) => `Sign with the name on the contract: ${name.trim()}.`;

export type ContractOffer = Omit<
  z.infer<typeof paymentContractSchema>,
  "accepted"
> & {
  artistPerformance?: boolean;
  genre?: string;
  conditionsVersion?: typeof dmfConditionsVersion | typeof venueConditionsVersion;
  soundcheckRequired?: "Yes" | "No";
  requests?: string;
  paymentType?: "Cash" | "Bank transfer" | "Mobilepay";
  performerEmail: string;
  bookingAct?: string;
  bookedMusicians?: number;
  performanceDate: string;
  fee: number;
  payOn: string;
  organizer: Pick<
    Venue,
    "name" | "legalName" | "address" | "cvr" | "email" | "phone"
  >;
  organizerSignedAt?: string;
  template: typeof dmfTemplate | typeof venueTemplate;
};

export type SignedContract = {
  retentionArchived?: boolean;
  linkKeyVersion?: 2;
  id: string;
  bookingId?: string;
  bookingVersion?: number;
  memberId?: string;
  paymentId?: string;
  musicianId: string;
  offer: ContractOffer;
  performer: Pick<
    Musician,
    "name" | "email" | "address" | "phone" | "band" | "cvr" | "payee"
  >;
  performerSigner: string;
  performerSignedAt: string;
};

export const paymentSchema = z.object({
  id: z.guid(),
  musicianId: z.guid(),
  paidOn: date,
  performedOn: date,
  band: text,
  reference: text,
  amount: z.number().int().positive().max(100000000),
  paymentType: z.enum(["Cash", "Bank transfer", "Mobilepay"]).optional(),
  kind: z.enum(["Payment", "Refund"]),
  originalPaymentId: z.string().min(1).max(128).optional(),
  notes: z.string().trim().max(2000),
});
export type Venue = z.infer<typeof venueSchema>;
export type Musician = Omit<
  z.infer<typeof musicianSchema>,
  "iban" | "mobilePayNumber"
> & {
  iban?: string;
  mobilePayNumber?: string;
  sensitiveRef?: string;
  /** When the musician last added a bank account from their own link. */
  bankUpdatedAt?: string;
  /** A CPR number is stored in the encrypted payout record (the number itself never sits in the workspace). */
  cprOnFile?: boolean;
  performance?: ArtistPerformance;
  id: string;
  createdAt: string;
  updatedAt: string;
  privacyAcknowledgement?: PrivacyAcknowledgement;
  retainedAnonymouslyAt?: string;
  deletedAt?: string;
  mergedInto?: string;
};
export type Payment = z.infer<typeof paymentSchema> & {
  /** Bookkeeping voucher (bilagsnummer), issued by Stagebook when the payment is recorded and never reused. */
  voucher?: string;
  name: string;
  venue: string;
  recordedAt: string;
  voidReason?: string;
  batchId?: string;
  bookingId?: string;
  memberId?: string;
};
export type Invite = {
  id: string;
  hash: string;
  musicianId?: string;
  expiresAt: string;
  revoked?: boolean;
  offer?: ContractOffer;
  signedAt?: string;
  registration?: true;
  bookingId?: string;
  bookingVersion?: number;
  memberId?: string;
  paymentId?: string;
  performer?: SignedContract["performer"];
  emailSentAt?: string;
};
export type Workspace = {
  revision: number;
  venue: Venue;
  musicians: Musician[];
  payments: Payment[];
  paymentReporting?: PaymentReporting;
  copenhagenCases?: CopenhagenCase[];
  invites: Invite[];
  contracts?: SignedContract[];
  bookings?: Booking[];
  bookingMail?: BookingMail[];
  bookingVerifications?: BookingVerification[];
  nightAccess?: Record<string, { id: string; name: string; until: string }>;
  /** One amount per date, without VAT. Never send it with the workspace: see app/api/night-results. */
  barSales?: Record<string, BarSales>;
  /** `sessions` changes when every signed-in device has to sign in again. */
  auth?: { email: string; passwordHash: string; sessions?: string };
  attempts?: { key: string; at: number }[];
};
export const empty = (): Workspace => ({
  revision: 0,
  venue: {
    name: "",
    legalName: "",
    address: "",
    cvr: "",
    email: "",
    phone: "",
    reference: "Live music fee",
    collectCpr: false,
  },
  musicians: [],
  payments: [],
  invites: [],
});
export const today = () => copenhagenDateTime().date;
const writtenDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** A stored day such as 2026-12-23, written out: Wed, 23 December 2026. */
export const longDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && isIsoDate(value) ? writtenDay.format(new Date(value + "T12:00:00Z")) : value;
export const money = (øre: number) =>
  new Intl.NumberFormat("da-DK", {
    style: "currency",
    currency: "DKK",
    minimumFractionDigits: øre % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(øre / 100);
export const net = (p: Payment) =>
  p.voidReason ? 0 : p.kind === "Refund" ? -p.amount : p.amount;
export function isoWeek(date: string) {
  // ISO weeks use date-only UTC arithmetic; the day count must be integral.
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const year = day.getUTCFullYear();
  const week = Math.ceil(
    ((day.valueOf() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7,
  );
  return year + "-W" + String(week).padStart(2, "0");
}
export function tariff(date: string) {
  if (date < "2026-04-01") return 0;
  return date >= "2027-04-01" ? 320000 : 315000;
}
export function tariffWarning(date: string, fee: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(fee) || fee <= 0)
    return "";
  const minimum = tariff(date);
  return fee < minimum
    ? "This fee is below DMF's minimum tariff of " +
        (minimum / 100).toLocaleString("da-DK") +
        " kr. per musician."
    : "";
}
export function hasOtherPaymentPath(
  state: Workspace,
  value: Pick<Payment, "musicianId" | "performedOn" | "band">,
  manual: boolean,
) {
  return state.payments.some(
    (p) =>
      !p.voidReason &&
      p.kind === "Payment" &&
      Boolean(p.bookingId) === manual &&
      p.musicianId === value.musicianId &&
      p.performedOn === value.performedOn &&
      bandKey(p.band) === bandKey(value.band),
  );
}
export function linkRefundToPayment(payments: readonly Payment[], refund: Payment, originalPaymentId: string): Payment {
  if (refund.kind !== "Refund" || refund.voidReason || refund.originalPaymentId)
    throw Error("Choose an unlinked, active refund.");
  const originals = payments.filter(payment => payment.id === originalPaymentId);
  const original = originals[0];
  if (originals.length !== 1 || original.kind !== "Payment" || original.voidReason ||
      original.musicianId !== refund.musicianId || refund.paidOn < original.paidOn)
    throw Error("Choose an active original payment for this musician, dated on or before the refund.");
  const refunded = payments.filter(item => !item.voidReason && item.kind === "Refund" && item.originalPaymentId === original.id)
    .reduce((sum, item) => sum + item.amount, 0);
  if (refund.amount > original.amount - refunded)
    throw Error("The refund exceeds the amount remaining on the original payment.");
  return {
    ...refund, originalPaymentId: original.id, bookingId: original.bookingId, memberId: original.memberId,
    performedOn: original.performedOn, band: original.band, venue: original.venue,
  };
}

export function paymentRecord(state: Workspace, input: unknown, requireRefundLink = false) {
  const payment = paymentSchema.parse(input);
  if (payment.paymentType && payment.paymentType !== "Bank transfer")
    throw Error("Payments are made by bank transfer only.");
  const musician = state.musicians.find(
    (item) => item.id === payment.musicianId,
  );
  if (!musician) throw Error("Select a registered musician.");
  if (payment.kind === "Payment" && needsCpr(musician) && !hasCpr(musician))
    throw Error(`Add ${musician.name}’s CPR number before recording a payment. Danish tax reporting requires it. Ask them to update their details, or add it under Musicians.`);
  if (
    state.payments.some(
      (item) => item.id === payment.id || item.batchId === payment.id,
    )
  )
    throw Error("This payment is already recorded.");
  const paid = state.payments
    .filter((item) => item.musicianId === musician.id)
    .reduce((sum, item) => sum + net(item), 0);
  if (payment.kind === "Refund" && payment.amount > paid)
    throw Error("The refund exceeds this musician’s net payments.");
  const { originalPaymentId, ...details } = payment;
  const row: Payment = { ...details, name: musician.name, venue: state.venue.name, recordedAt: new Date().toISOString() };
  if (row.kind === "Refund" && originalPaymentId) return linkRefundToPayment(state.payments, row, originalPaymentId);
  if (row.kind === "Refund" && requireRefundLink) throw Error("Choose the original payment for this refund.");
  return row;
}
const voucherPattern = /^SB-(\d{4})-(\d{4,})$/;
/**
 * Give every payment record without a voucher the next number in its payment year,
 * SB-YYYY-NNNN. Older records are numbered first, in the order they were recorded,
 * so the sequence has no gaps. Call it before saving new payment records.
 */
export function issueVouchers(state: Pick<Workspace, "payments">, incoming: Payment[] = []) {
  const next = new Map<string, number>();
  for (const payment of state.payments) {
    const match = payment.voucher?.match(voucherPattern);
    if (match) next.set(match[1], Math.max(next.get(match[1]) ?? 1, Number(match[2]) + 1));
  }
  const missing = [...state.payments.filter((payment) => !payment.voucher)]
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id));
  for (const payment of [...missing, ...incoming.filter((payment) => !payment.voucher)]) {
    const year = payment.paidOn.slice(0, 4);
    const number = next.get(year) ?? 1;
    payment.voucher = `SB-${year}-${String(number).padStart(4, "0")}`;
    next.set(year, number + 1);
  }
  return incoming;
}
const bandPaymentSchema = paymentSchema.omit({ musicianId: true }).extend({
  target: z.literal("band"),
  band: text.min(1),
  kind: z.literal("Payment"),
  memberIds: z.array(z.guid()).min(1),
});

export const bandKey = (band: string) =>
  band.trim().replace(/\s+/g, " ").toLowerCase();

export function paymentRecords(state: Workspace, input: unknown, requireRefundLink = false): Payment[] {
  if (
    !input ||
    typeof input !== "object" ||
    !("target" in input) ||
    input.target !== "band"
  )
    return [paymentRecord(state, input, requireRefundLink)];

  const { id, memberIds, ...details } = bandPaymentSchema.parse(input);
  if (
    state.payments.some(
      (payment) => payment.batchId === id || payment.id === id,
    )
  )
    throw Error("This band payment is already recorded.");
  const members = state.musicians.filter(
    (musician) =>
      !musician.deletedAt && bandKey(musician.band) === bandKey(details.band),
  );
  const selected = new Set(memberIds);
  if (
    memberIds.length !== selected.size ||
    members.length !== selected.size ||
    !members.every(({ id }) => selected.has(id))
  )
    throw Error(
      "This band’s membership changed. Refresh before recording the payment.",
    );

  return members.map((musician) => ({
    ...paymentRecord(state, {
      ...details,
      band: members[0].band.trim(),
      id: crypto.randomUUID(),
      musicianId: musician.id,
    }),
    batchId: id,
  }));
}

export const musicianEditSchema = z.object({
  id: z.guid(),
  updatedAt: z.string(),
  profile: musicianProfileSchema,
});

export function updateMusician(
  state: Workspace,
  input: z.infer<typeof musicianEditSchema>,
) {
  const index = state.musicians.findIndex(({ id }) => id === input.id);
  const current = state.musicians[index];
  if (!current) return "Musician not found.";
  if (current.deletedAt)
    return "Restore this musician before editing their details.";
  if (current.updatedAt !== input.updatedAt)
    return "This musician was updated elsewhere. Close and reopen their details.";
  if (
    state.musicians.some(
      ({ id, email, mergedInto }) =>
        !mergedInto &&
        id !== input.id &&
        email.toLowerCase() === input.profile.email,
    )
  )
    return "That email is already registered to another musician.";

  const validation = (
    current.sensitiveRef &&
    (input.profile.preferredPaymentType || "Bank transfer") ===
      (current.preferredPaymentType || "Bank transfer")
      ? musicianProfileSchema
      : musicianSchema
  ).safeParse(input.profile);
  if (!validation.success) return validation.error.issues[0].message;
  state.musicians[index] = {
    ...current,
    ...input.profile,
    cpr: input.profile.cpr || current.cpr,
    cprOnFile: Boolean(input.profile.cpr) || current.cprOnFile || Boolean(current.cpr),
    updatedAt: new Date().toISOString(),
  };
  return null;
}

export const musicianStatusSchema = musicianEditSchema.omit({ profile: true });
export function setMusicianDeleted(
  state: Workspace,
  input: z.infer<typeof musicianStatusSchema>,
  deleted: boolean,
) {
  const musician = state.musicians.find((item) => item.id === input.id);
  if (!musician) return "Musician not found.";
  if (musician.retainedAnonymouslyAt) return "This profile was anonymised.";
  if (musician.mergedInto)
    return "This profile was merged into another musician.";
  if (Boolean(musician.deletedAt) === deleted) return null;
  if (musician.updatedAt !== input.updatedAt)
    return "This musician was updated elsewhere. Close and reopen their details.";
  const at = new Date().toISOString();
  musician.updatedAt = at;
  if (deleted) {
    musician.deletedAt = at;
    for (const invite of state.invites)
      if (
        invite.musicianId === musician.id &&
        !invite.offer &&
        !invite.signedAt
      )
        invite.revoked = true;
  } else delete musician.deletedAt;
  return null;
}

export function mergeMusicians(
  state: Workspace,
  input: { from: string; into: string; updatedAt: string; email: string },
) {
  const from = state.musicians.find((m) => m.id === input.from && !m.deletedAt);
  const into = state.musicians.find((m) => m.id === input.into && !m.deletedAt);
  if (
    !from ||
    !into ||
    from.id === into.id ||
    from.updatedAt !== input.updatedAt ||
    from.email.toLowerCase() !== input.email ||
    into.email.toLowerCase() !== input.email
  )
    return "These profiles changed or use different emails. Refresh and review both entries.";
  if (
    state.bookings?.some(
      (b) =>
        b.members.some((m) => m.musicianId === from.id) &&
        b.members.some((m) => m.musicianId === into.id),
    )
  )
    return "Both profiles appear in the same booking. Correct that roster before merging.";
  for (const booking of state.bookings || [])
    for (const member of booking.members) {
      if (member.musicianId !== from.id) continue;
      const {
        registration,
        account,
        iban,
        phone,
        payee,
        cvr,
        name,
        email,
        address,
        band,
      } = from;
      member.sensitiveRef ??= from.sensitiveRef;
      member.payout ??= { registration, account, iban, phone, payee, cvr };
      member.performer ??= { name, email, address, phone, band, cvr, payee };
      member.musicianId = into.id;
    }
  for (const payment of state.payments)
    if (payment.musicianId === from.id) payment.musicianId = into.id;
  for (const invite of state.invites)
    if (invite.musicianId === from.id && !invite.signedAt) {
      if (invite.offer) invite.musicianId = into.id;
      else invite.revoked = true;
    }
  from.deletedAt = new Date().toISOString();
  from.updatedAt = from.deletedAt;
  from.mergedInto = into.id;
  into.updatedAt = from.deletedAt;
  return null;
}
export function publicMusician(musician: Musician) {
  const {
    cpr,
    registration,
    account,
    iban,
    mobilePayNumber,
    sensitiveRef,
    ...profile
  } = musician;
  return profile;
}

export function clientWorkspace(state: Workspace) {
  const publicMusicians = state.musicians.map(publicMusician);
  return {
    revision: state.revision,
    venue: state.venue,
    payments: state.payments,
    reporting: reportingMonths(state),
    invites: state.invites.map(({ hash, offer, performer, ...invite }) => ({
      ...invite,
      performanceDate: offer?.performanceDate,
      performerEmail: offer?.performerEmail,
    })),
    contracts: (state.contracts ?? []).map((contract) => ({
      id: contract.id,
      performer: contract.performer.name,
      date: contract.offer.performanceDate,
      finalized: Boolean(contract.offer.organizerSignedAt),
      /** On the venue's own terms, so there is a finished PDF. Older contracts keep the DMF terms they were signed on. */
      pdf: contract.offer.conditionsVersion === venueConditionsVersion && !contract.retentionArchived,
    })),
    musicians: publicMusicians.filter((musician) => !musician.deletedAt),
    deletedMusicians: publicMusicians.filter(
      (musician) =>
        Boolean(musician.deletedAt) &&
        !musician.mergedInto &&
        !musician.retainedAnonymouslyAt,
    ),
  };
}
export type ClientWorkspace = ReturnType<typeof clientWorkspace>;
export function demoWorkspace(): Workspace {
  const state = empty();
  state.venue = {
    ...state.venue,
    name: "The Listening Room",
    legalName: "Example Venue ApS",
    address: "Example Street 12, Copenhagen",
    cvr: "12345678",
    email: "venue@example.com",
  };
  for (const [name, band, number] of [
    ["Sofie Lund", "Sofie Lund Trio", 1],
    ["Emil Berg", "Sofie Lund Trio", 2],
    ["Clara Voss", "Clara Voss", 3],
    ["Noah Jensen", "After Hours", 4],
  ] as const) {
    const id = "00000000-0000-4000-8000-00000000000" + number;
    state.musicians.push({
      id,
      name,
      band,
      email: "musician" + number + "@example.com",
      phone: "",
      address: "Example address",
      payee: "Individual",
      cpr: "",
      cprOnFile: true,
      cvr: "",
      account: "0000000000",
      registration: "0000",
      createdAt: "2026-11-01",
      updatedAt: "2026-11-01",
    });
    state.payments.push({
      id: "example-" + number,
      musicianId: id,
      name,
      venue: state.venue.name,
      band,
      paidOn: "2026-11-06",
      performedOn: "2026-11-05",
      reference: "Example transfer",
      amount: 315000,
      kind: "Payment",
      notes: "",
      recordedAt: "2026-11-06",
    });
  }
  issueVouchers(state);
  return state;
}
