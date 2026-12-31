import type { ContractPdfInput } from "./contract-pdf.ts";
import { venueConditionsVersion } from "./contract-conditions.ts";
import type { Invite, SignedContract, Workspace } from "./model.ts";

/** Contracts on the venue's own terms have a PDF. Older ones keep the DMF terms they were signed on. */
export const hasContractPdf = (offer?: { conditionsVersion?: string }) => offer?.conditionsVersion === venueConditionsVersion;

export async function contractFile(input: ContractPdfInput) {
  // The PDF tools are large, and most requests never make a contract.
  const { contractPdf } = await import("./contract-pdf.ts");
  const act = input.offer.bookingAct || input.performer.band || input.performer.name;
  const safe = act.normalize("NFD").replace(/[Øø]/g, "o").replace(/[Ææ]/g, "ae").replace(/[^A-Za-z0-9 -]/g, "").trim().replace(/\s+/g, "-").slice(0, 60);
  return {
    filename: `Contract-${safe || "performance"}-${input.offer.performanceDate}.pdf`,
    content: await contractPdf(input),
  };
}

/** The signed contract if there is one, otherwise the agreement waiting for the musician's signature. */
export function inviteDocument(state: Workspace, invite: Invite): ContractPdfInput | undefined {
  const signed: SignedContract | undefined = state.contracts?.find((item) => item.id === invite.id && !item.retentionArchived);
  if (signed) return signed;
  if (!invite.offer || !invite.performer) return undefined;
  return { id: invite.id, offer: invite.offer, performer: invite.performer };
}

export function pdfResponse(file: { filename: string; content: Uint8Array }) {
  return new Response(Buffer.from(file.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${file.filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
