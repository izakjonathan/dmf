import "server-only";
import { venueIdSchema } from "./directory-model";
import { listMemberships } from "./runtime-db";

export function workbookDirectoryBinding() {
  const actor = process.env.CONTROL_WORKBOOK_DIRECTORY_ACTOR;
  const venue = venueIdSchema.safeParse(process.env.CONTROL_WORKBOOK_DIRECTORY_VENUE);
  if (!actor || !venue.success) return null;
  return { actor, venue: venue.data.toLowerCase() };
}

export async function workbookDirectoryMembership(binding: NonNullable<ReturnType<typeof workbookDirectoryBinding>>) {
  return (await listMemberships(binding.actor)).find((membership) => membership.id === binding.venue);
}
