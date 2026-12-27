import { z } from "zod";
import { admin, fail, json, sameOrigin, workspaceOperation } from "@/lib/server";

export const maxDuration = 60;

const target = z.union([
  z.object({ musicianId: z.guid() }),
  z.object({ bookingId: z.guid(), memberId: z.guid() }),
]);

export async function POST(req: Request) {
  try {
    sameOrigin(req);
    await admin();
    const fields = target.parse(await req.json());
    const result = await workspaceOperation("sensitiveView", { ...fields, mode: "reveal" });
    // Paying someone takes their bank details, never their CPR number.
    const details = result.records[0];
    return json({ details: "bookingId" in fields && details ? { ...details, cpr: undefined } : details });
  } catch (error) {
    return fail(error);
  }
}
