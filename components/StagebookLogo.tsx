import { stagebookLogo } from "@/lib/stagebook-logo";

/** The Stagebook logo in the colour of the text around it. It is as tall as the font size it is given. */
export function StagebookLogo() {
  return <svg className="stagebook-logo" role="img" aria-label="Stagebook" viewBox={`0 0 ${stagebookLogo.width} ${stagebookLogo.height}`} fill="currentColor">
    <path d={stagebookLogo.path} />
  </svg>;
}
