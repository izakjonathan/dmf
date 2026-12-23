import { assertCurrentAgreement, receiptContract } from "@/lib/contract-access";
import { contractFile, hasContractPdf, inviteDocument, pdfResponse } from "@/lib/contract-document";
import { limitPublic } from "@/lib/public-limits";
import { fail, findInvite, readState, RequestError, workspaceOperation } from "@/lib/server";

type Context = { params: Promise<{ token: string }> };
export const maxDuration = 60;

/** The musician's own contract as a PDF: the copy to read before signing, or the signed copy. */
export async function GET(req: Request, context: Context) {
  try {
    await limitPublic(req, "contract-pdf", 30, 60);
    const state = await readState();
    const { token } = await context.params;
    if (new URL(req.url).searchParams.has("receipt")) {
      const contract = receiptContract(state, token);
      if (!hasContractPdf(contract.offer)) throw new RequestError("This contract has no PDF. Open it and print it instead.", 404);
      await workspaceOperation("auditView", { viewer: "musician", bookingId: contract.bookingId, musicianId: contract.musicianId });
      return pdfResponse(await contractFile(contract));
    }
    const invite = findInvite(state, token);
    assertCurrentAgreement(state, invite);
    const document = inviteDocument(state, invite);
    if (!document || !hasContractPdf(document.offer)) throw new RequestError("This contract has no PDF.", 404);
    return pdfResponse(await contractFile(document));
  } catch (error) {
    return fail(error);
  }
}
