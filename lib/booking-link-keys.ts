import { createHmac, timingSafeEqual } from "node:crypto";

export function bookingLinkToken(secret: string, scope: "booking" | "booking-contract", id: string) {
  return createHmac("sha256", secret).update("stagebook-" + scope + ":" + id).digest("hex");
}

export function acceptsBookingLink(id: string, raw: string, key: string) {
  return /^[a-f0-9]{64}$/.test(raw) &&
    timingSafeEqual(Buffer.from(bookingLinkToken(key, "booking", id), "hex"), Buffer.from(raw, "hex"));
}
