import { bandGradientPng } from "@/lib/band-gradient-png";
import { readBandPhoto } from "@/lib/band-photo";

/** A band's picture as a file: its gradient (8 characters) or its own picture (32). Neither says anything about the booking. */
export async function GET(_req: Request, { params }: { params: Promise<{ seed: string }> }) {
  const { seed } = await params;
  if (/^[a-f0-9]{8}$/.test(seed))
    return new Response(bandGradientPng(seed, { width: 800, height: 280 }), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" },
    });
  if (!/^[a-f0-9]{32}(-wide)?$/.test(seed)) return new Response("Not found", { status: 404 });
  const photo = await readBandPhoto(seed).catch(() => undefined);
  if (!photo) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  // Kept for a day by the browser only, so a removed picture does not live on in a shared cache.
  return new Response(photo, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400" } });
}
