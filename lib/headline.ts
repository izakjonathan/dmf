const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
/** A small number as a word, at the start of a sentence. */
export const countWord = (count: number) => words[count] ?? String(count);

/** "1 act", "2 acts" */
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

type Act = {
  confirmedAt?: string; cancelled?: boolean; tentative?: boolean; workflow: { action: string };
};

/** The title of Today: the job for tonight in one line, instead of the name of the page. */
export function tonightHeadline(tonight: readonly Act[], needing: number, night = "tonight") {
  const acts = tonight.filter((act) => !act.cancelled && !act.tentative);
  const to = (action: string) => acts.filter((act) => act.workflow.action === action).length;
  const [sign, send, details] = [to("sign"), to("send"), to("details") + to("issue")];
  const jobs = sign + send + details;
  const contracts = (count: number) => `${countWord(count)} contract${count === 1 ? "" : "s"}`;
  if (jobs && jobs === sign) return `${contracts(sign)} to sign for ${night}`;
  if (jobs && jobs === send) return `Contracts to send for ${countWord(send).toLowerCase()} act${send === 1 ? "" : "s"} ${night}`;
  if (jobs) return `${countWord(jobs)} act${jobs === 1 ? " needs" : "s need"} you ${night}`;
  if (acts.length && acts.every((act) => act.confirmedAt)) return "Everyone has played";
  if (acts.length) return `${night[0].toUpperCase() + night.slice(1)} is ready on your side`;
  if (needing) return `${countWord(needing)} booking${needing === 1 ? " needs" : "s need"} you`;
  return `No show ${night}`;
}
