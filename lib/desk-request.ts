import { builtVersion } from "./app-version.ts";

export const deskUrl = "/api/workspace?desk=1";

/** Says which version this page was built from. */
export const versionScript = `window.stagebookVersion=${JSON.stringify(builtVersion)}`;

/** Runs while the page is read (app/page.tsx), so the answer is on its way while the page's code still loads. */
export const deskScript = `window.deskAnswer=fetch("${deskUrl}",{cache:"no-store"}).catch(function(){})`;

type Asked = { deskAnswer?: Promise<Response | undefined> };

/** The answer to that first question. Only once: every later read asks again. */
export function takeDeskAnswer() {
  const asked = window as Asked;
  const answer = asked.deskAnswer;
  delete asked.deskAnswer;
  return answer;
}
