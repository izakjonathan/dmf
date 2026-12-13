import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { ThemeRuntime } from "@/components/ThemeRuntime";
import "./tokens.css";
import "./style.css";
import "./interface.css";
import "./desk.css";
import "./performance.css";
import "./actions.css";
import "./running-order.css";
import "./theme-studio.css";
import "./calendar.css";
import "./typography.css";
import "./new-dock.css";
import "./honorarium-report.css";
import "./bento.css";
import "./show-workspace.css";
import "./stagebook.css";
import "./control-center.css";
import "./desktop-ledger.css";
import "./control-desk.css";
export const metadata: Metadata = {
  title: "Stagebook · Venue bookings and contracts",
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
export const viewport: Viewport = { colorScheme: "dark", viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.variable}>
      <head><link id="stagebook-theme-css" rel="stylesheet" href="/theme.css" /></head>
      <body><ThemeRuntime />{children}</body>
    </html>
  );
}
