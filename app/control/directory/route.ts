import { admin, demoEnabled, noteError, RequestError } from "@/lib/server";
import { workbookDirectoryBinding, workbookDirectoryMembership } from "../workbook-directory";
import { controlAvailable, controlProductionOrigin } from "../environment";
import { controlPermissions, directoryChange, venueIdSchema } from "../directory-model";
import { DirectoryConflict, readDirectory, saveDirectoryEntry } from "../runtime-db";

const headers = { "Cache-Control": "private, no-store" };
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers });

async function directoryRequest(req: Request, write: boolean) {
  const url = new URL(req.url);
  const productionOrigin = controlProductionOrigin();
  if (!controlAvailable() || (productionOrigin && req.headers.get("host") !== new URL(productionOrigin).host)) return error("Not found.", 404);
  try {
    await admin();
    const binding = demoEnabled() ? null : workbookDirectoryBinding();
    if (!binding) return error("A venue directory hasn’t been linked.", 503);
    if (write && req.headers.get("origin") !== (productionOrigin || url.origin)) return error("Invalid request origin.", 403);
    const parsedVenue = venueIdSchema.safeParse(url.searchParams.get("venue"));
    if (!parsedVenue.success) return error("Choose a venue.", 400);
    if (parsedVenue.data.toLowerCase() !== binding.venue) return error("You do not have permission for this action.", 403);
    const membership = await workbookDirectoryMembership(binding);
    if (!membership || (write && !controlPermissions(membership.role).editDirectory)) return error("You do not have permission for this action.", 403);
    if (!write) return Response.json(await readDirectory(binding.actor, membership.id), { headers });
    const body = await req.json().catch(() => null);
    const change = directoryChange.safeParse(body);
    if (!change.success) return error("Check the directory fields and try again.", 400);
    await saveDirectoryEntry(binding.actor, membership.id, { ...change.data, id: change.data.id.toLowerCase() });
    return new Response(null, { status: 204, headers });
  } catch (issue) {
    if (issue instanceof RequestError && issue.status === 401) return error("Sign in to Stagebook Control.", 401);
    if (issue instanceof DirectoryConflict) return error(issue.message, 409);
    noteError(issue);
    return error("The directory is temporarily unavailable.", 503);
  }
}

export const GET = (req: Request) => directoryRequest(req, false);
export const POST = (req: Request) => directoryRequest(req, true);
