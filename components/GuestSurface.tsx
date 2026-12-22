import "@fontsource-variable/schibsted-grotesk";
import type { ReactNode } from "react";
import { guestSchemeScript, SchemeRuntime } from "./SchemeSwitch";

/** The frame of the pages bands and musicians open from an email. They follow the light or dark setting of the phone. */
export function GuestSurface({ children }: { children: ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: guestSchemeScript }} />
      <SchemeRuntime fallback="system" />
      <div className="shell workspace-shell control-desk calm-desk guest-desk">{children}</div>
    </>
  );
}
