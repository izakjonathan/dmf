import type { WorkspacePage } from "@/lib/workspace-location";

export const controlNavigation = [
  { label: "Operations", pages: ["Overview", "Bookings", "Calendar", "Contracts"] },
  { label: "Finance", pages: ["Payments", "Reports", "Tax reporting"] },
  { label: "Management", pages: ["Musicians", "Venue"] },
] as const satisfies readonly { label: string; pages: readonly WorkspacePage[] }[];

export const controlNavigationIcons = {
  Overview: "overview", Bookings: "list", Calendar: "calendar", Contracts: "file",
  Payments: "wallet", Reports: "chart", "Tax reporting": "receipt", Musicians: "people", Venue: "settings",
} as const;
