import { z } from "zod";
import { bandGradientPng } from "@/lib/band-gradient-png";

/** The picture of a band as a file, for emails. The seed says nothing about the booking. */
export async function GET(_req: Request, { params }: { params: Promise<{ seed: string }> }) {
  const seed = z.string().regex(/^[a-f0-9]{8}$/).safeParse((await params).seed);
  if (!seed.success) return new Response("Not found", { status: 404 });
  return new Response(bandGradientPng(seed.data, { width: 800, height: 280 }), {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
