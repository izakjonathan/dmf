import { z } from "zod";
import { fail, json, manager, readState, RequestError, sameOrigin, withConflictRetry, writeState } from "@/lib/server";
import { today } from "@/lib/basics";
import { date } from "@/lib/model";
import { BarSalesError, barSalesInput, nightsSince, resultOfNight, resultsOfMonth, saveBarSales } from "@/lib/night-result";

export const maxDuration = 60;

const query = z.union([
  z.strictObject({ date }),
  z.strictObject({ from: date, bar: z.enum(["yes", "no"]) }),
  z.strictObject({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }),
]);

/** Kept apart from the workspace, so bar sales never reach a page that does not ask for them. */
export async function GET(req: Request) {
  try {
    await manager();
    const input = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!input.success) throw new RequestError("Choose a night or a month.");
    const state = await readState();
    if ("from" in input.data) return json({ nights: nightsSince(state, input.data.from, today(), input.data.bar === "yes") });
    return json("date" in input.data ? { night: resultOfNight(state, input.data.date, today()) ?? null }
      : resultsOfMonth(state, input.data.month, today()));
  } catch (error) {
    return fail(error);
  }
}

async function handlePost(req: Request) {
  try {
    sameOrigin(req);
    await manager();
    const input = barSalesInput.parse(await req.json());
    const state = await readState();
    try {
      saveBarSales(state, input, "manual", today());
    } catch (error) {
      if (error instanceof BarSalesError) return json({ error: error.message, current: error.current ?? null }, 409);
      throw error;
    }
    const saved = await writeState(state);
    return json({ night: resultOfNight(saved, input.date, today()) ?? null });
  } catch (error) {
    return fail(error);
  }
}

export const POST = (req: Request) => withConflictRetry(req, handlePost);
