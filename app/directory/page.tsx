import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { admin, demoEnabled, RequestError } from "@/lib/server";
import ControlDirectory from "../control/ControlDirectory";
import { controlAvailable, controlProductionOrigin } from "../control/environment";
import { workbookDirectoryBinding, workbookDirectoryMembership } from "../control/workbook-directory";
import { DirectoryFrame } from "../control/DirectoryFrame";

export const dynamic = "force-dynamic";

export const metadata = { title: "Artist directory" };

export default async function DirectoryPage() {
  if (!controlAvailable()) notFound();
  const productionOrigin = controlProductionOrigin();
  if (productionOrigin && (await headers()).get("host") !== new URL(productionOrigin).host) notFound();

  try {
    await admin();
  } catch (issue) {
    if (issue instanceof RequestError && issue.status === 401) redirect("/");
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

  return <DirectoryFrame title="Artist directory">
    <article className="today-stage directory-none">
      <div className="stage-panel desk-glass">
        <div>
          <h2>Not available yet</h2>
          <p>{binding ? "Could not open the linked venue directory." : "A venue directory hasn’t been linked to this Stagebook workspace."}</p>
        </div>
      </div>
    </article>
  </DirectoryFrame>;
}
