import { bandGradient, bandPicture, bandSeed } from "@/lib/band-gradient";

/**
 * The picture of a band: its own, or a gradient until it has one. Use it only where one band is shown.
 * `picture` is what bandPicture() gives; pages that know the booking can pass that instead.
 */
export function BandPicture({ booking, picture = booking && bandPicture(booking) }: { booking?: { id: string; photo?: string }; picture?: string }) {
  if (!picture) return null;
  const photo = picture.length === 32;
  // The gradient stays underneath while the picture loads, and when it can't be shown.
  const gradient = `url("${bandGradient(booking ? bandSeed(booking.id) : photo ? picture.slice(0, 8) : picture)}")`;
  return <span className="stage-frame band-picture" data-photo={photo || undefined} aria-hidden="true"
    style={{ backgroundImage: photo ? `url("/api/band-picture/${picture}"), ${gradient}` : gradient }} />;
}
