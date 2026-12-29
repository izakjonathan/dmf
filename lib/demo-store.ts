import { randomBytes } from "node:crypto";
import { contactBookingId, isCurrentBookingMail, type Booking } from "./bookings.ts";
import { venueConditionsVersion, venueTemplate } from "./contract-conditions.ts";
import { demoWorkspace, issueVouchers, today, type Workspace } from "./model.ts";

export const publicTestEnabled = () => process.env.STAGEBOOK_STORAGE !== "postgres" && process.env.STAGEBOOK_PUBLIC_TEST === "1";

export function demoEnabled() {
  if (process.env.STAGEBOOK_STORAGE === "postgres") return false;
  return publicTestEnabled() || (process.env.STAGEBOOK_DEMO === "1" && process.env.VERCEL_ENV !== "production" &&
    !process.env.BLOB_READ_WRITE_TOKEN);
}

const runtime = globalThis as typeof globalThis & {
  stagebookDemo?: { state: Workspace; secret: string };
};

function demo() {
  return (runtime.stagebookDemo ??= {
    state: process.env.STAGEBOOK_DEMO_WEEKS === "0" ? seedWorkspace() : withWeeks(seedWorkspace()),
    secret: randomBytes(32).toString("hex"),
  });
}

/** Numbers in order, not at random: a preview runs on several servers that each make their own sample, and a page open on one must be understood by the next. */
let samples = 0;
const samplePrefix = "00000000-0000-4000-9000-";
const sampleId = () => `${samplePrefix}${String(++samples).padStart(12, "0")}`;

export function seedWorkspace() {
  samples = 0;
  const state = demoWorkspace();
  state.venue.name = "Stagebook Test Venue";
  state.auth = { email: "admin@example.test", passwordHash: "" };
  state.bookings = state.musicians.slice(0, 2).map((musician, index) => ({
    id: sampleId(), act: index ? "After Hours Quartet" : "Sofie Lund Trio",
    date: today(), dueOn: today(), fee: 315000, expectedMembers: 1,
    contactEmail: musician.email, contactName: musician.name,
    artistFirst: true, companyFirst: true, version: 1, sourceVersion: 1,
    paymentType: "Bank transfer",
    performance: { start: index ? "22:00" : "19:00", end: index ? "23:30" : "21:00", sets: 2, minutesPerSet: 35, requests: "" },
    members: [{ id: sampleId(), musicianId: musician.id, name: musician.name, email: musician.email }],
  }));
  return state;
}

const seasonActs = [
  ["Northern Standards", "Jazz"], ["Harbour Lights", "Indie"], ["Copper Street", "Soul"], ["Kitchen Radio", "Indie"],
  ["The Late Room", "Jazz"], ["Velvet Ferry", "Soul"], ["Mads and the Moths", "Folk"], ["Night Harbour", "Electronic"],
] as const;

/** Half a year of played shows and two weeks ahead, so a preview has numbers and fees to look at. Every name and amount is invented. */
function withWeeks(state: Workspace) {
  const noon = Date.parse(today() + "T12:00:00Z");
  const day = (offset: number) => new Date(noon + offset * 86_400_000).toISOString().slice(0, 10);
  const base = (act: string, offset: number, start: string, end: string, fee: number): Booking => ({
    id: sampleId(), act, date: day(offset), dueOn: day(offset + 14), fee, expectedMembers: 1, members: [], slot: { start, end },
    contactName: "Sample Contact", contactEmail: "contact@example.test", paymentType: "Bank transfer", artistFirst: true, companyFirst: true, version: 1, sourceVersion: 1,
    operations: { booker: "Sample Booker", ticketPrice: 110 },
  });
  const { venue, musicians } = state;
  state.contracts ??= [];
  state.barSales ??= {};
  /** A show that has been: everyone signed and played. `paid` is false for the fees still to pay. */
  const played = (act: string, genre: string, offset: number, people: number[], sold: number, paid: boolean) => {
    const booking = base(act, offset, "20:00", "22:00", 315000), at = day(offset) + "T22:30:00.000Z";
    const performance = { start: "20:00", end: "22:00", genre, sets: 2, minutesPerSet: 45, requests: "" };
    booking.members = people.map((index) => {
      const musician = musicians[index], id = sampleId(), contractId = sampleId();
      const paymentId = paid ? sampleId() : undefined;
      state.contracts!.push({
        id: contractId, bookingId: booking.id, bookingVersion: 1, memberId: id, musicianId: musician.id, performerSigner: musician.name, performerSignedAt: at, ...(paymentId && { paymentId }),
        performer: { name: musician.name, email: musician.email, address: musician.address, phone: musician.phone, band: act, cvr: "", payee: "Individual" },
        offer: { ...performance, returnBy: day(offset), specialTerms: "", organizerSigner: "Sample Manager", organizerSignedAt: at, performerEmail: musician.email, bookingAct: act, performanceDate: day(offset), fee: 315000, payOn: day(offset + 14), organizer: venue, template: venueTemplate, conditionsVersion: venueConditionsVersion },
      });
      if (paymentId) state.payments.push({
        id: paymentId, musicianId: musician.id, name: musician.name, venue: venue.name, band: act, paidOn: day(Math.min(0, offset + 5)), performedOn: day(offset),
        reference: "Live music fee", amount: 315000, paymentType: "Bank transfer", kind: "Payment", notes: "", recordedAt: day(Math.min(0, offset + 5)), bookingId: booking.id, memberId: id,
      });
      return { id, musicianId: musician.id, name: musician.name, email: musician.email, contractId, attendance: "played" as const, ...(paymentId && { paymentId }) };
    });
    Object.assign(booking, {
      performance, expectedMembers: people.length, approvedVersion: 1, approvedBy: "Sample Manager", approvedAt: at, contractsVersion: 1, contractsSentVersion: 1, contractsSentAt: at,
      confirmedAt: at, confirmedBy: "Sample Manager", operations: { ...booking.operations, ticketsSold: sold },
    });
    state.bookings!.push(booking);
    state.barSales![day(offset)] = { amount: sold * 7600, source: "manual", by: "Sample Manager", at };
  };
  for (let offset = -183, show = 0; offset < -9; offset++) {
    const weekday = new Date(noon + offset * 86_400_000).getUTCDay();
    if (weekday !== 5 && weekday !== 6 && !(weekday === 4 && show % 3 === 0)) continue;
    const [act, genre] = seasonActs[show % seasonActs.length];
    const sold = Math.round((weekday === 5 ? 92 : weekday === 6 ? 74 : 38) * (0.7 + (offset + 183) / 420) * (0.8 + (show * 7 % 9) / 20) * ({ Soul: 1.25, Jazz: 1.05, Folk: 0.75 }[genre as string] ?? 0.9));
    played(act, genre, offset, show % 2 ? [0, 1] : [show % 4], sold, true);
    show++;
  }
  played("Copper Street", "Soul", -8, [1, 3], 96, false);
  played("Clara Voss", "Folk", -2, [2], 61, false);
  issueVouchers(state);
  state.bookings!.push(
    base("Northern Standards", 2, "20:00", "22:00", 315000), base("Clara Voss", 6, "20:30", "21:45", 315000),
    base("Harbour Lights", 7, "21:00", "23:00", 315000), { ...base("The Late Room", 11, "20:00", "21:30", 315000), tentative: true },
  );
  return state;
}

export const demoSecret = () => demo().secret;

export const hasSampleData = (state: Workspace) => Boolean(state.bookings?.some(({ id }) => id.startsWith(samplePrefix)));
/** Sample shows belong to nobody, so their made-up addresses never get an email. */
export const sampleRecipient = (bookingId: string, to: string) =>
  bookingId.startsWith(samplePrefix) && /@(.+\.)?example(\.(com|net|org|test))?$|\.(test|example|invalid)$/i.test(to.trim());

/** The preview's sample data as a stored workspace. Only the login and the revision are kept from what was there. */
export function sampleWorkspace(current: Workspace): Workspace {
  const state = withWeeks(seedWorkspace());
  state.musicians.forEach((musician, index) => {
    // One musician without bank details and one with a new account, as in the preview.
    Object.assign(musician, index === 3 ? { registration: "", account: "" } : { registration: "0000", account: "000000000" + (index + 1) });
  });
  const unpaid = state.bookings!.findLast((booking) => booking.act === "Clara Voss" && booking.members.length)!;
  unpaid.members[0].payout = { registration: "0000", account: "0000000009" };
  state.revision = current.revision;
  state.auth = structuredClone(current.auth);
  return state;
}

type NewBooking = {
  requestId: string; date: string; act: string; contactName: string;
  contactEmail: string; contactPhone?: string; booker: string; fee: number; ticketPrice: number; tentative?: boolean;
  start: string; end: string; venueNotes?: string;
};

export function demoOperation(
  action: string,
  data: object,
  bookingUrl: (id: string) => string,
  store: { state: Workspace } = demo(),
) {
  const input = data as { state?: Workspace; expected?: number; ifRevision?: number; booking?: NewBooking; sold?: number; id?: string; links?: { id: string }[] };
  const state = store.state;
  const bookings = (state.bookings ??= []);
  const delivery = { sent: 0, failed: 0 };
  const result = () => ({ state: structuredClone(store.state), delivery });

  switch (action) {
    case "metadata": return { initialized: true };
    case "read": return input.ifRevision === state.revision ? { unchanged: true } : result();
    case "write":
      if (!input.state || input.expected !== state.revision) return { error: "CONFLICT" };
      store.state = structuredClone(input.state);
      return result();
    case "createBooking": {
      const value = input.booking;
      if (!value || bookings.some((b) => b.id === value.requestId)) return result();
      const booking: Booking = {
        id: value.requestId, date: value.date, dueOn: value.date, act: value.act,
        contactName: value.contactName, contactEmail: value.contactEmail, contactPhone: value.contactPhone,
        expectedMembers: 1, fee: value.fee, paymentType: "Bank transfer", members: [],
        slot: { start: value.start, end: value.end }, ...(value.venueNotes && { venueNotes: value.venueNotes }),
        version: 1, sourceVersion: 1, artistFirst: true, companyFirst: true,
        operations: { booker: value.booker, ticketPrice: value.ticketPrice / 100 },
        ...(value.tentative && { tentative: true }),
      };
      bookings.push(booking);
      if (!booking.tentative) (state.bookingMail ??= []).push({
        id: "invitation:" + booking.id, bookingId: booking.id, sourceVersion: 1,
        to: booking.contactEmail, kind: "invitation", status: "pending", createdAt: new Date().toISOString(),
        subject: "Test booking invitation", body: bookingUrl(contactBookingId(booking)) + "\n" + bookingUrl(booking.id),
      });
      state.revision++;
      return result();
    }
    case "ticketSales": {
      const booking = bookings.find((b) => b.id === input.id);
      if (!booking || booking.cancelled || booking.date > today()) return { error: "BOOKING_INPUT" };
      booking.operations = { ...booking.operations, ticketsSold: input.sold };
      state.revision++;
      return result();
    }
    case "bookingMail":
      for (const mail of state.bookingMail ?? []) {
        if (mail.status !== "pending") continue;
        const booking = bookings.find((b) => b.id === mail.bookingId);
        if (booking && !isCurrentBookingMail(mail, booking)) {
          mail.status = "superseded";
          state.revision++;
          continue;
        }
        mail.status = "sent";
        mail.sentAt = new Date().toISOString();
        if (mail.kind === "invitation" && booking) booking.inviteSentAt = mail.sentAt;
        delivery.sent++;
        state.revision++;
      }
      return result();
    case "emailContracts":
      for (const { id } of input.links ?? []) {
        const invite = state.invites.find((entry) => entry.id === id);
        if (!invite || invite.emailSentAt) continue;
        invite.emailSentAt = new Date().toISOString();
        delivery.sent++;
        state.revision++;
      }
      return result();
    // Invented bank details for the sample musicians, so Payments can be tried. The last of them has none, and the third has a new account since the last payment, to show what that looks like.
    case "sensitiveView": {
      const { bookingId, memberId, mode } = data as { bookingId?: string; memberId?: string; mode?: string };
      const sample = (id: string) => /^00000000-0000-4000-8000-00000000000([123])$/.exec(id)?.[1];
      const lastPaid = (id: string) => state.payments.filter((payment) => payment.musicianId === id && payment.bookingId !== bookingId).map(({ paidOn }) => paidOn).sort().at(-1);
      return { records: (bookings.find((booking) => booking.id === bookingId)?.members ?? []).filter((member) => (!memberId || member.id === memberId) && sample(member.musicianId))
        .map((member) => ({ id: member.id, registration: mode === "reveal" ? "0000" : "••••", account: mode === "reveal" ? "000000000" + sample(member.musicianId) : "••••000" + sample(member.musicianId),
          ...(sample(member.musicianId) === "3" && lastPaid(member.musicianId) && { changedSince: lastPaid(member.musicianId) }) })) };
    }
    case "auditView": return {};
    case "contractView": return { contract: structuredClone(state.contracts?.find((contract) => contract.id === input.id) ?? null) };
    default: throw Error("Unsupported test workspace operation.");
  }
}
