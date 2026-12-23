import "server-only";
import { venueIdSchema } from "./directory-model";
import type { DirectoryCopy } from "@/lib/workspace-backup";
import { listMemberships, readDirectory } from "./runtime-db";

export function workbookDirectoryBinding() {
  const actor = process.env.CONTROL_WORKBOOK_DIRECTORY_ACTOR;
  const venue = venueIdSchema.safeParse(process.env.CONTROL_WORKBOOK_DIRECTORY_VENUE);
  if (!actor || !venue.success) return null;
  return { actor, venue: venue.data.toLowerCase() };
}

export async function workbookDirectoryMembership(binding: NonNullable<ReturnType<typeof workbookDirectoryBinding>>) {
  return (await listMemberships(binding.actor)).find((membership) => membership.id === binding.venue);
}

/** Everything the daily backup needs to put the directory back, or null when no directory is linked. */
export async function copyDirectory(): Promise<DirectoryCopy | null> {
  const binding = workbookDirectoryBinding();
  if (!binding) return null;
  const membership = await workbookDirectoryMembership(binding);
  // Without a membership the database answers with an empty directory, which must not pass for a copy.
  if (!membership) throw new Error("The directory could not be opened.");
  return { venue: { id: membership.id, name: membership.name }, member: { actor: binding.actor, role: membership.role },
    ...await readDirectory(binding.actor, membership.id) };
}
