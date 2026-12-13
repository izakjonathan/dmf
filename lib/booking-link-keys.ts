import { createHmac, timingSafeEqual } from "node:crypto";

export function bookingLinkToken(secret: string, scope: "booking" | "booking-contract", id: string) {
  return createHmac("sha256", secret).update("stagebook-" + scope + ":" + id).digest("hex");
}

export function acceptsBookingLink(id: string, raw: string, key: string, previous?: string) {
  if (!/^[a-f0-9]{64}$/.test(raw)) return false;
  const candidate = Buffer.from(raw, "hex");
  return [key, previous].some(secret => secret &&
    timingSafeEqual(Buffer.from(bookingLinkToken(secret, "booking", id), "hex"), candidate));
}
