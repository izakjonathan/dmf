import { databaseMailSummary } from "./workspace-db-mail";
import { bookingGuestId, bookingOverview, bookingRegistrationExpired, bookingRegistrationClosed, contactBookingId } from "./bookings";
import { clientWorkspace, type Workspace } from "./model";
import { bookingToken, demoEnabled, spreadsheet } from "./server";
import { publicTestEnabled } from "./demo-store";

export function bookingView(state: Workspace) {
  return {
    bookings: bookingOverview(state).map((booking) => {
      const registrationExpired = bookingRegistrationExpired(booking);
      const registrationClosed = Boolean(booking.cancelled || booking.tentative || booking.retentionArchived ||
        booking.sourceError || bookingRegistrationClosed(booking));
      const available = !registrationExpired && !registrationClosed;
      return {
        ...booking,
        registrationExpired,
        registrationClosed,
        link: available ? "/b/" + bookingToken(bookingGuestId(booking)) : undefined,
        contactLink: available ? "/b/" + bookingToken(contactBookingId(booking)) : undefined,
      };
    }),
    sheet: spreadsheet(),
  };
}

export function workspaceView(state: Workspace) {
  return {
    workspace: clientWorkspace(state), ...bookingView(state),
    ...(demoEnabled() && { demo: true, publicTest: publicTestEnabled() }),
    ...(process.env.STAGEBOOK_STORAGE === "postgres" && { database: true, mailQueue: databaseMailSummary(state) }),
  };
}

export type WorkspaceView = ReturnType<typeof workspaceView>;
