import { paletteCss } from "@/lib/theme";
import { readCachedTheme, themeConfigured } from "@/lib/theme-store";

export const dynamic = "force-dynamic";
export async function GET() {
  const type = { "Content-Type": "text/css; charset=utf-8" };
  try {
    const { palette } = themeConfigured() ? await readCachedTheme() : { palette: {} };
    return new Response(paletteCss(palette), {
      headers: {
        ...type,
        "Cache-Control": "public, max-age=0, must-revalidate",
        "Vercel-CDN-Cache-Control": "public, s-maxage=10",
      },
    });
  } catch {
    // Don't overwrite an already-loaded palette with empty CSS during an outage.
    return new Response("", { status: 503, headers: { ...type, "Cache-Control": "no-store" } });
  }
}
