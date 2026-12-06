import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import "./style.css";
import "./interface.css";
import "./desk.css";
import "./performance.css";
import "./actions.css";
import "./running-order.css";
export const metadata: Metadata = {
  title: "Stagebook · Venue bookings and contracts",
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
export const viewport: Viewport = { colorScheme: "dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <body>{children}</body>
    </html>
  );
}
