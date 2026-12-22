import { GuestStage } from "@/components/GuestStage";
import { GuestSurface } from "@/components/GuestSurface";

export const metadata = {
  title: "Staff links are no longer active | Stagebook",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function Page() {
  return (
    <GuestSurface>
      <main className="guest-page guest-single">
        <GuestStage scene="door" title="Staff links are no longer active">
          <p>Ask the venue for the schedule or to record attendance.</p>
        </GuestStage>
      </main>
    </GuestSurface>
  );
}
