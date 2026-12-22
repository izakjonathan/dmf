import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { admin, demoEnabled, RequestError } from "@/lib/server";
import Dashboard from "@/components/Dashboard";
import { StageArt } from "@/components/StageArt";
import { ControlSurface } from "@/components/WorkspaceSurface";
import ControlDirectory from "./ControlDirectory";
import { controlAvailable, controlProductionOrigin } from "./environment";
import { workbookDirectoryBinding, workbookDirectoryMembership } from "./workbook-directory";
import { DirectoryFrame } from "./DirectoryFrame";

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

  return <DirectoryFrame title="Artist directory" intro="Musicians and bands saved for this venue.">
    <article className="today-stage directory-none">
      <StageArt scene="people" />
      <div className="stage-panel desk-glass">
        <div>
          <h2>Not available yet</h2>
          <p>{binding ? "Could not open the linked venue directory." : "A venue directory hasn’t been linked to this Stagebook workspace."}</p>
        </div>
      </div>
    </article>
  </DirectoryFrame>;
}
