import { revalidateTag } from "next/cache";
import { admin, fail, json, RequestError, sameOrigin } from "@/lib/server";
import { criticalContrastWarnings, publishSchema } from "@/lib/theme";
import { readTheme, themeConfigured, ThemeConflict, themeTag, writeTheme } from "@/lib/theme-store";

export async function GET() {
  try {
    await admin();
    return json({ ...(await readTheme()), enabled: themeConfigured() });
  } catch (error) {
    if (error instanceof RequestError) return fail(error);
    return json({ error: "Could not load the published colors." }, 503);
  }
}

async function smallJson(req: Request): Promise<unknown> {
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new RequestError("Expected a JSON palette.", 415);
  const reader = req.body?.getReader();
  if (!reader) throw new RequestError("Missing palette.");
  let text = "", size = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > 4096) throw new RequestError("Palette is too large.", 413);
      text += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("Invalid palette.");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function PUT(req: Request) {
  try {
    sameOrigin(req);
    await admin();
    if (!themeConfigured()) throw new RequestError("Publishing isn't enabled in this environment.", 503);
    const parsed = publishSchema.safeParse(await smallJson(req));
    if (!parsed.success) throw new RequestError("Use six-digit hex colors for known palette controls.");
    const blocked = criticalContrastWarnings(parsed.data.palette);
    if (blocked.length) throw new RequestError("Increase contrast before publishing: " + blocked.join(", ") + ".");
    const saved = await writeTheme(parsed.data.palette, parsed.data.revision);
    revalidateTag(themeTag, { expire: 0 });
    return json({ ...saved, enabled: true });
  } catch (error) {
    if (error instanceof ThemeConflict)
      return json({ error: "Someone published a newer palette. Load the live colors before publishing again." }, 409);
    if (error instanceof RequestError) return fail(error);
    return json({ error: "Could not publish the palette. Check the live colors before retrying." }, 503);
  }
}
