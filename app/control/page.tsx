import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { admin, demoEnabled, RequestError } from "@/lib/server";
import Dashboard from "@/components/Dashboard";
import { ControlSurface } from "@/components/WorkspaceSurface";
import ControlDirectory from "./ControlDirectory";
import { controlAvailable, controlProductionOrigin } from "./environment";
import { workbookDirectoryBinding, workbookDirectoryMembership } from "./workbook-directory";
import { signOutWorkbook } from "./workbook-actions";
import styles from "./control.module.css";

export const dynamic = "force-dynamic";

export default async function ControlPage({ searchParams }: {
  searchParams: Promise<{ directory?: string | string[] }>;
}) {
  if (!controlAvailable()) notFound();
  const productionOrigin = controlProductionOrigin();
  if (productionOrigin && (await headers()).get("host") !== new URL(productionOrigin).host) notFound();

  const { directory } = await searchParams;
  if (directory !== "1") {
    return <ControlSurface><Dashboard control /></ControlSurface>;
  }

  try {
    await admin();
  } catch (issue) {
    if (issue instanceof RequestError && issue.status === 401) redirect("/control");
    throw issue;
  }
  const binding = demoEnabled() ? null : workbookDirectoryBinding();
  let activeVenue;
  try {
    if (binding) activeVenue = await workbookDirectoryMembership(binding);
  } catch {
    // The operational workspace remains accessible while the directory is offline.
  }
  if (activeVenue) return <ControlDirectory activeVenue={activeVenue} />;

  return <div className={`${styles.shell} ${styles.gate}`} data-control-workspace="">
    <main className={styles.gateMain}>
      <h1>Artist directory unavailable</h1>
      <article>
        <p>{binding ? "Could not open the linked venue directory." : "A venue directory hasn’t been linked to this Stagebook workspace."}</p>
        <a href="/control">Back to Control Center</a>
        <form action={signOutWorkbook}><button>Sign out</button></form>
      </article>
    </main>
  </div>;
}
