import { z } from "zod";
import { contractFile, hasContractPdf, pdfResponse } from "@/lib/contract-document";
import { admin, fail, readState, RequestError } from "@/lib/server";

type Context = { params: Promise<{ id: string }> };
export const maxDuration = 60;

/** A musician's contract as a PDF, for the signed-in venue. */
export async function GET(_req: Request, context: Context) {
  try {
    await admin();
    const id = z.string().uuid("This contract could not be found.").parse((await context.params).id);
    const contract = (await readState()).contracts?.find((item) => item.id === id && !item.retentionArchived);
    if (!contract || !hasContractPdf(contract.offer)) throw new RequestError("This contract has no PDF.", 404);
    return pdfResponse(await contractFile(contract));
  } catch (error) {
    return fail(error);
  }
}
