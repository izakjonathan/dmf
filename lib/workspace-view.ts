import { bookingOverview, contactBookingId } from "./bookings";
import { clientWorkspace, type Workspace } from "./model";
import { bookingToken, spreadsheet } from "./server";

export function bookingView(state: Workspace) {
  return {
    bookings: bookingOverview(state).map((booking) => ({
      ...booking,
      link: "/b/" + bookingToken(booking.id),
      contactLink: "/b/" + bookingToken(contactBookingId(booking)),
    })),
    sheet: spreadsheet(),
  };
}

export function workspaceView(state: Workspace) {
  return { workspace: clientWorkspace(state), ...bookingView(state) };
}

export type WorkspaceView = ReturnType<typeof workspaceView>;
