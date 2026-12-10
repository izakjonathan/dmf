export const workspaceSlugs = {
  Calendar: "calendar",
  Bookings: "bookings",
  Payments: "payments",
  Contracts: "contracts",
  Overview: "overview",
  Musicians: "musicians",
  Reports: "reports",
  "Tax reporting": "tax-reporting",
  Venue: "venue",
} as const;

export type WorkspacePage = keyof typeof workspaceSlugs;

export function workspaceLocation(search: string, hash = "", defaultPage: WorkspacePage = "Calendar") {
  const params = new URLSearchParams(search);
  const payment = params.get("bookingPayments");
  const review = params.get("review");
  const calendar = params.get("calendar");
  const booking = params.get("booking");
  if (payment) return { page: "Payments" as const, booking: payment, review: "" };
  if (review) return { page: "Contracts" as const, booking: "", review };
  if (calendar || (booking && hash === "#confirm-performance"))
    return { page: "Calendar" as const, booking: calendar || booking || "", review: "" };
  if (booking) return { page: "Bookings" as const, booking, review: "" };
  const page = (Object.keys(workspaceSlugs) as WorkspacePage[])
    .find((candidate) => workspaceSlugs[candidate] === params.get("view"));
  return { page: page || defaultPage, booking: "", review: "" } as const;
}

export function workspacePath(page: WorkspacePage) {
  return "/?view=" + workspaceSlugs[page];
}

export function controlWorkspaceHref(path: string, venue: string) {
  const url = new URL(path, "https://stagebook.invalid");
  url.searchParams.set("venue", venue);
  return "/control" + url.search + url.hash;
}
