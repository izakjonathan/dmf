import { z } from "zod";

export const venueIdSchema = z.string().uuid();
const name = z.string().trim().min(1).max(160);
const id = z.string().uuid();
export const directoryChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("musician"), id, create: z.boolean(), name,
    instrument: z.string().trim().max(100), note: z.string().trim().max(1000),
    bandIds: z.array(id).max(100).transform(ids => [...new Set(ids.map(value => value.toLowerCase()))]),
  }).strict(),
  z.object({ kind: z.literal("band"), id, create: z.boolean(), name }).strict(),
]);

export type DirectoryChange = z.infer<typeof directoryChange>;
export type Musician = { id: string; name: string; instrument: string; note: string; bandIds: string[] };
export type Band = { id: string; name: string };
export type Directory = { musicians: Musician[]; bands: Band[] };
export type ControlRole = "admin" | "booker" | "finance";
export type VenueMembership = { id: string; name: string; role: ControlRole };

export function controlRole(value: unknown): value is ControlRole {
  return value === "admin" || value === "booker" || value === "finance";
}

export function controlPermissions(role: ControlRole) {
  const manage = role === "admin" || role === "booker";
  return {
    editDirectory: manage,
    editBookings: manage,
    recordPayments: role === "admin" || role === "finance",
    resetDemo: role === "admin",
  };
}
