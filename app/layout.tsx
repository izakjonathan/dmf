import type { Metadata, Viewport } from "next";
import "./foundation.css";
import "./screens.css";
import "./control.css";
import "./guest.css";
import "./taste.css";
import { fontClasses } from "./fonts/allo";
import { phoneSizeScript } from "@/lib/phone-scale";

export const metadata: Metadata = {
  title: { default: "Stagebook", template: "%s · Stagebook" },
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
// The page keeps its size when a field is tapped. iPhones still allow pinching to zoom.
export const viewport: Viewport = { colorScheme: "dark", viewportFit: "cover", initialScale: 1, maximumScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: phoneSizeScript }} />
        {children}
      </body>
    </html>
  );
}
