import type { Metadata, Viewport } from "next";
import "./foundation.css";
import "./screens.css";
import "./control.css";
import "./guest.css";
import { GeistSans } from "geist/font/sans";
export const metadata: Metadata = {
  title: "Stagebook · Venue bookings and contracts",
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
export const viewport: Viewport = { colorScheme: "dark", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
