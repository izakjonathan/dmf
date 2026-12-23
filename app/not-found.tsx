import type { Metadata } from "next";
import { GuestStage } from "@/components/GuestStage";
import { GuestSurface } from "@/components/GuestSurface";

export const metadata: Metadata = { title: "Page not found · Stagebook" };

export default function NotFound() {
  return (
    <GuestSurface>
      <main className="guest-page guest-single">
        <GuestStage title="We can’t find this page" actions={<a className="button action-primary" href="/">Go to Stagebook</a>}>
          <p>The link may be incomplete or out of date. If a venue sent it to you, ask them for a new link.</p>
        </GuestStage>
      </main>
    </GuestSurface>
  );
}
