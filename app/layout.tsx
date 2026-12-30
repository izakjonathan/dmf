import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./foundation.css";
import "./screens.css";
import "./control.css";
import "./guest.css";
import "./taste.css";
import { fontClasses } from "./fonts/allo";
import { isPhone, phoneScale } from "@/lib/phone-scale";

export const metadata: Metadata = {
  title: { default: "Stagebook", template: "%s · Stagebook" },
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
/** The owner's choice: on a phone everything is three quarters of its written size, so more fits. Tablets and computers are not changed. */
export async function generateViewport(): Promise<Viewport> {
  const size = isPhone((await headers()).get("user-agent")) ? phoneScale : 1;
  return {
    colorScheme: "dark", viewportFit: "cover", initialScale: size,
    // The page keeps its size when a field is tapped. iPhones still allow pinching to zoom.
    maximumScale: size,
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
