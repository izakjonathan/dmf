import { bookingGuestId, contactBookingId, type Booking } from "./bookings.ts";
import { nextPaymentDay } from "./booking-changes.ts";
import { today, type Workspace } from "./model.ts";
import { operationalDatabase, WorkspaceDatabaseError } from "./workspace-db.ts";
import { dispatchDatabaseMail, queueDatabaseInvitations, workspaceMailConfigured } from "./workspace-db-mail.ts";

type CreateBooking = {
  requestId: string; date: string; act: string; contactName: string; contactEmail: string;
  contactPhone?: string; booker: string; fee: number; ticketPrice: number;
  start: string; end: string; venueNotes?: string;
};

export const postgresWorkspaceEnabled = () => process.env.STAGEBOOK_STORAGE === "postgres";

export async function postgresWorkspaceOperation(action: string, input: object, bookingUrl: (id: string) => string) {
  const db = operationalDatabase();
  const data = input as {
    id?: string; ifRevision?: number; state?: Workspace; expected?: number;
    booking?: CreateBooking; sold?: number; bookingId?: string; memberId?: string; musicianId?: string;
    mode?: string; viewer?: string; links?: { id: string; url: string }[];
  };
  if (action === "health") return { quota: workspaceMailConfigured() ? 1 : null, version: "postgres" };
  if (action === "bookingMail") return dispatchDatabaseMail(data.bookingId);
  if (action === "emailContracts") return queueDatabaseInvitations(data.links ?? []);
  if (action === "metadata") return db.metadata();
  if (action === "read") {
    const result = await db.read(data.ifRevision);
    return result.unchanged ? { unchanged: true } : { state: result.state };
  }
  if (action === "write" && data.state && typeof data.expected === "number")
    return { state: await db.write(data.state, data.expected) };
  if (action === "sensitiveView") return db.sensitiveView(data);
  if (action === "auditView") {
    await db.audit("contract_read", (data.viewer === "receipt" || data.viewer === "musician") ? "receipt" : "admin", data.bookingId, [data.musicianId ?? null]);
    return { ok: true };
  }

  const { state } = await db.current();
  if (action === "syncBookings") return { state };
  if (action === "sheetBookingReview") {
    if (!state.bookings?.some(booking => booking.id === data.id))
      throw new WorkspaceDatabaseError("Booking not found.", 404);
    return { state };
  }
  if (action === "contractView") {
    const contract = state.contracts?.find(item => item.id === data.id);
    if (contract) await db.audit("contract_read", "admin", contract.bookingId, [contract.musicianId]);
    return { contract: contract ?? null };
  }

  if (action === "createBooking" && data.booking) {
    const fields = data.booking;
    state.bookings ??= [];
    if (state.bookings.some(entry => entry.id === fields.requestId)) return { state };
    const booking: Booking = {
      id: fields.requestId,
      ...(process.env.STAGEBOOK_BOOKING_SIGNING_SECRET && { linkKeyVersion: 2 as const }),
      date: fields.date, dueOn: nextPaymentDay(fields.date), act: fields.act, fee: fields.fee,
      contactName: fields.contactName, contactEmail: fields.contactEmail, contactPhone: fields.contactPhone,
      expectedMembers: 1, members: [], paymentType: "Bank transfer",
      slot: { start: fields.start, end: fields.end }, ...(fields.venueNotes && { venueNotes: fields.venueNotes }),
      version: 1, sourceVersion: 1, artistFirst: true, companyFirst: true, venueFeeAgreed: true,
      operations: { booker: fields.booker, ticketPrice: fields.ticketPrice / 100 },
    };
    state.bookings.push(booking);
    state.bookingMail ??= [];
    state.bookingMail.push({
      id: "invitation:" + booking.id + ":1", bookingId: booking.id, sourceVersion: 1,
      to: booking.contactEmail, kind: "invitation", status: "pending", createdAt: new Date().toISOString(),
      subject: "Complete your booking for " + booking.act,
      body: "Add the show details using your private contact link:\n" + bookingUrl(contactBookingId(booking)) +
        "\n\nShare this booking link with the musicians:\n" + bookingUrl(bookingGuestId(booking)),
    });
  } else if (action === "ticketSales" && Number.isInteger(data.sold) && data.sold! >= 0) {
    const booking = state.bookings?.find(entry => entry.id === data.id);
    if (!booking || booking.cancelled || booking.retentionArchived || booking.sourceError || booking.date > today())
      throw new WorkspaceDatabaseError("Choose a current booking that has taken place.", 409);
    const price = booking.operations?.ticketPrice;
    booking.operations = { ...booking.operations, ticketsSold: data.sold };
    if (typeof price === "number" && Number.isFinite(price))
      booking.operations.entranceIncome = Math.round(price * data.sold! * 100) / 100;

  } else {
    throw new WorkspaceDatabaseError("Unsupported database workspace operation.", 400);
  }
  const expected = state.revision++;
  try {
    return { state: await db.write(state, expected) };
  } catch (issue) {
    // A concurrent retry of the same create request should resolve to the original booking.
    if (!(issue instanceof WorkspaceDatabaseError) || issue.code !== "WORKSPACE_CONFLICT" || action !== "createBooking") throw issue;
    const latest = (await db.current()).state;
    if (!latest.bookings?.some(booking => booking.id === data.booking?.requestId)) throw issue;
    return { state: latest };
  }
}
