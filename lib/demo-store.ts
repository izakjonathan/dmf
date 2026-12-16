import { randomBytes } from "node:crypto";
import { contactBookingId, isCurrentBookingMail, type Booking } from "./bookings.ts";
import { demoWorkspace, today, type Workspace } from "./model.ts";

export const publicTestEnabled = () => process.env.STAGEBOOK_STORAGE !== "postgres" && process.env.STAGEBOOK_PUBLIC_TEST === "1";

export function demoEnabled() {
  if (process.env.STAGEBOOK_STORAGE === "postgres") return false;
  return publicTestEnabled() || (process.env.STAGEBOOK_DEMO === "1" && process.env.VERCEL_ENV !== "production" &&
    !process.env.GOOGLE_SCRIPT_URL && !process.env.GOOGLE_SCRIPT_SECRET &&
    !process.env.GOOGLE_SPREADSHEET_ID && !process.env.BLOB_READ_WRITE_TOKEN);
}

const runtime = globalThis as typeof globalThis & {
  stagebookDemo?: { state: Workspace; secret: string };
};

function demo() {
  return (runtime.stagebookDemo ??= {
    state: seedWorkspace(),
    secret: randomBytes(32).toString("hex"),
  });
}

export function seedWorkspace() {
  const state = demoWorkspace();
  state.venue.name = "Stagebook Test Venue";
  state.auth = { email: "admin@example.test", passwordHash: "" };
  state.bookings = state.musicians.slice(0, 2).map((musician, index) => ({
    id: crypto.randomUUID(), act: index ? "After Hours Quartet" : "Sofie Lund Trio",
    date: today(), dueOn: today(), fee: 315000, expectedMembers: 1,
    contactEmail: musician.email, contactName: musician.name,
    artistFirst: true, companyFirst: true, version: 1, sourceVersion: 1,
    paymentType: "Bank transfer",
    performance: { start: index ? "22:00" : "19:00", end: index ? "23:30" : "21:00", sets: 2, minutesPerSet: 35, requests: "" },
    members: [{ id: crypto.randomUUID(), musicianId: musician.id, name: musician.name, email: musician.email }],
  }));
  return state;
}

export const demoSecret = () => demo().secret;

type NewBooking = {
  requestId: string; date: string; act: string; contactName: string;
  contactEmail: string; contactPhone?: string; booker: string; fee: number; ticketPrice: number; tentative?: boolean;
  start: string; end: string; venueNotes?: string;
};

export function demoSheets(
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
    case "sheetBookingReview": return result();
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
    case "syncBookings":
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
    case "sensitiveView": return { records: [] };
    case "health": return { quota: null, scheduled: false, onEdit: false, version: "test" };
    case "auditView": return {};
    case "contractView": return { contract: structuredClone(state.contracts?.find((contract) => contract.id === input.id) ?? null) };
    default: throw Error("Unsupported test workspace operation.");
  }
}
