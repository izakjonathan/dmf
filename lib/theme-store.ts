import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { unstable_cache } from "next/cache";
import { publicTestEnabled } from "./demo-store";
import { paletteSchema, type Palette, type ThemeSnapshot } from "./theme";

const key = "stagebook-site-colors-v1.json";
export const themeTag = "stagebook-site-colors-v1";

export const themeConfigured = () =>
  !publicTestEnabled() && Boolean(process.env.BLOB_READ_WRITE_TOKEN) &&
  (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production");

export async function readTheme(): Promise<ThemeSnapshot> {
  if (!themeConfigured()) return { palette: {}, revision: null };
  const entry = await get(key, {
    access: "private",
    useCache: false,
    abortSignal: AbortSignal.timeout(3500),
  });
  if (!entry) return { palette: {}, revision: null };
  if (entry.statusCode !== 200 || !entry.blob.etag) throw new Error("Missing theme revision.");
  const palette = paletteSchema.parse(await new Response(entry.stream).json());
  return { palette, revision: entry.blob.etag };
}

export const readCachedTheme = unstable_cache(readTheme, [themeTag], {
  tags: [themeTag],
  revalidate: 300,
});

export class ThemeConflict extends Error {}
export async function writeTheme(palette: Palette, revision: string | null): Promise<ThemeSnapshot> {
  const current = await readTheme();
  if (current.revision !== revision) throw new ThemeConflict();
  try {
    const saved = await put(key, JSON.stringify(paletteSchema.parse(palette)), {
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      ...(revision === null ? { allowOverwrite: false } : { ifMatch: revision }),
      abortSignal: AbortSignal.timeout(4500),
    });
    return { palette, revision: saved.etag };
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) throw new ThemeConflict();
    // A competing first publish may have created the file after the initial read.
    if (revision === null) {
      const after = await readTheme().catch(() => null);
      if (after?.revision) throw new ThemeConflict();
    }
    throw error;
  }
}
