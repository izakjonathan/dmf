import { signatureCount } from "./contract-payment-view.ts";

const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
/** A small number as a word, at the start of a sentence. */
export const countWord = (count: number) => words[count] ?? String(count);

type Act = {
  confirmedAt?: string; cancelled?: boolean; tentative?: boolean; expectedMembers: number;
  members: Parameters<typeof signatureCount>[0]["members"]; workflow: { action: string };
};

/** The title of Today: the job for tonight in one line, instead of the name of the page. */
export function tonightHeadline(tonight: readonly Act[], needing: number, night = "tonight") {
  const acts = tonight.filter((act) => !act.cancelled && !act.tentative);
  const to = (action: string) => acts.filter((act) => act.workflow.action === action).length;
  const [sign, send, details] = [to("sign"), to("send"), to("details") + to("issue")];
  const jobs = sign + send + details;
  const contracts = (count: number) => `${countWord(count)} contract${count === 1 ? "" : "s"}`;
  if (jobs && jobs === sign) return { title: `${contracts(sign)} to sign for ${night}`, note: "Nobody can be paid until this is done." };
  if (jobs && jobs === send) return { title: `Contracts to send for ${countWord(send).toLowerCase()} act${send === 1 ? "" : "s"} ${night}`, note: "You have signed. Now the musicians need theirs." };
  if (jobs) return { title: `${countWord(jobs)} act${jobs === 1 ? " needs" : "s need"} you ${night}`, note: "Nobody can be paid until this is done." };
  if (acts.length && acts.every((act) => act.confirmedAt)) return { title: "Everyone has played", note: "" };
  if (acts.length) {
    const unsigned = acts.some((act) => { const { signed, needed } = signatureCount(act); return signed < needed; });
    return { title: `${night[0].toUpperCase() + night.slice(1)} is ready on your side`, note: unsigned ? "The musicians still have to sign." : "" };
  }
  if (needing) return { title: `${countWord(needing)} booking${needing === 1 ? " needs" : "s need"} you`, note: `No show ${night}.` };
  return { title: `No show ${night}`, note: "Nothing needs you right now." };
}
