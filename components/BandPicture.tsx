import { bandGradient, bandSeed } from "@/lib/band-gradient";

/** The picture of a band: a gradient of its own, until the band has a picture. Use it only where one band is shown. */
export function BandPicture({ booking, seed = booking && bandSeed(booking) }: { booking?: string; seed?: string }) {
  if (!seed) return null;
  return <span className="stage-frame band-picture" aria-hidden="true" style={{ backgroundImage: `url("${bandGradient(seed)}")` }} />;
}
