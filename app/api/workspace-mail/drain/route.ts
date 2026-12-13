import { admin, dispatchBookingMail, fail, json, sameOrigin } from "@/lib/server";
import { workspaceView } from "@/lib/workspace-view";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (process.env.STAGEBOOK_STORAGE !== "postgres") return new Response(null, { status: 404 });
  try {
    sameOrigin(request);
    await admin();
    const result = await dispatchBookingMail();
    return json({ ...workspaceView(result.state), delivery: result.delivery });
  } catch (error) {
    return fail(error);
  }
}
