import { forgetResult, keepResult, keptResult } from "./kept-results.ts";

type Act = { id: string; members: readonly { id: string }[] };
const key = (act: Act) => "accounts:" + act.id + ":" + act.members.map(({ id }) => id).join(":");
const asking = new Map<string, Promise<unknown>>();
const askedAt = new Map<string, number>();
/** Long enough for an act to use the answer the page just waited for, instead of asking twice. */
const freshMs = 3_000;

/** The last answer about who has bank details, if there is one. It never holds a full account number. */
export const keptAccounts = <T>(act: Act) => keptResult(key(act)) as T | undefined;

/** Asks which fees have bank details. Payments and its acts share one question, and a failed one leaves no old answer behind. */
export function lookUpAccounts<T>(act: Act, ask: (id: string) => Promise<T>, again = false): Promise<T> {
  const name = key(act), kept = keptResult(name);
  if (!again && kept && Date.now() - (askedAt.get(name) ?? 0) < freshMs) return Promise.resolve(kept as T);
  const running = asking.get(name);
  if (running && !again) return running as Promise<T>;
  const question: Promise<T> = ask(act.id).then((found) => {
    // Signing out or a newer question makes this answer out of date.
    if (asking.get(name) === question) { keepResult(name, found); askedAt.set(name, Date.now()); }
    return found;
  }, (error) => { if (asking.get(name) === question) forgetResult(name); throw error; })
    .finally(() => { if (asking.get(name) === question) asking.delete(name); });
  asking.set(name, question);
  return question;
}

/** Signing out drops the questions still on their way too. */
export function forgetAccounts() { asking.clear(); askedAt.clear(); }
