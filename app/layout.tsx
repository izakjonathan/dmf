import type { Metadata, Viewport } from "next";
import { defaultPaletteCss } from "@/lib/theme";
import { themeSetup } from "@/lib/color-mode";
import { ThemeRuntime } from "@/components/ThemeRuntime";
import "./style.css";
import "./interface.css";
import "./desk.css";
import "./performance.css";
import "./actions.css";
import "./running-order.css";
import "./theme-studio.css";
import "./swiss.css";
export const metadata: Metadata = {
  title: "Stagebook · Venue bookings and contracts",
  description:
    "Venue bookings, musician registration, contracts and payment records.",
};
export const viewport: Viewport = { colorScheme: "light dark" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeSetup }} />
        <style dangerouslySetInnerHTML={{ __html: defaultPaletteCss() }} />
        <link id="stagebook-theme-css" rel="stylesheet" href="/theme.css?v=2" />
      </head>
      <body><ThemeRuntime />{children}</body>
    </html>
  );
}
