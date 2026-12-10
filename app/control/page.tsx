import { createHash } from "node:crypto";
import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { controlActor, controlAuthConfigured } from "./auth";
import { controlAvailable, controlProductionOrigin } from "./environment";
import { venueIdSchema } from "./directory-model";
import { listMemberships } from "./runtime-db";
import { ControlSignIn, ControlSignOut } from "./SessionForms";
import ControlDirectory from "./ControlDirectory";
import Dashboard from "@/components/Dashboard";
import { ControlSurface } from "@/components/WorkspaceSurface";
import { controlCodeCookie, controlCodeEmail } from "./sign-in-state";
import styles from "./control.module.css";

export const dynamic = "force-dynamic";

function Gate({ title, children }: { title: string; children: ReactNode }) {
  return <div className={`${styles.shell} ${styles.gate}`} data-control-workspace="">
    <header className={styles.identity}><strong className={styles.wordmark}>stagebook<span>.</span></strong><span>Control Center</span></header>
    <main className={styles.gateMain}><h1>{title}</h1><article>{children}</article></main>
  </div>;
}

export default async function ControlPage({ searchParams }: { searchParams: Promise<{ venue?: string | string[]; directory?: string | string[]; link?: string | string[]; step?: string | string[]; error?: string | string[] }> }) {
  if (!controlAvailable()) notFound();
  const productionOrigin = controlProductionOrigin();
  if (productionOrigin && (await headers()).get("host") !== new URL(productionOrigin).host) notFound();
  if (!controlAuthConfigured()) return <Gate title="Control setup pending"><p>Neon Auth is awaiting configuration for this deployment.</p></Gate>;
  let actor: string | null;
  try { actor = await controlActor(); }
  catch { return <Gate title="Sign-in unavailable"><p>Could not check your session. Refresh and try again.</p></Gate>; }
  const { venue, directory, link, step, error } = await searchParams;
  if (!actor) {
    const codeStep = step === "code" && controlCodeEmail.safeParse((await cookies()).get(controlCodeCookie)?.value).success;
    const message = (step === "code" && !codeStep) || link === "expired" ? "expired" : typeof error === "string" ? error : undefined;
    return <Gate title={codeStep ? "Enter your sign-in code" : "Sign in to Control"}>
      <ControlSignIn codeStep={codeStep} error={message} />
    </Gate>;
  }
  let memberships;
  try { memberships = await listMemberships(actor); }
  catch { return <Gate title="Workspace unavailable"><p>Could not load venue memberships. Try again or contact the preview administrator.</p><ControlSignOut /></Gate>; }
  const active = venue === undefined ? memberships[0] : venueIdSchema.safeParse(venue).success && memberships.find(item => item.id === String(venue).toLowerCase());
  if (!active) return <Gate title="Venue access required">
    <p>{memberships.length ? "Choose a venue assigned to your account." : "Ask the preview administrator to assign your account to a venue."}</p>
    {memberships.length > 0 && <a href="/control">Open your assigned venue</a>}
    <ControlSignOut />
  </Gate>;
  const scope = createHash("sha256").update(JSON.stringify([actor, active.id])).digest("hex");
  if (directory === "1") return <ControlDirectory key={scope} activeVenue={active} memberships={memberships} />;
  return <ControlSurface key={scope} venue={active.id}>
    <Dashboard control={{
      directoryHref: "/control?directory=1&venue=" + encodeURIComponent(active.id),
      account: <ControlSignOut />,
    }} />
  </ControlSurface>;
}
