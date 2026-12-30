import type { ReactNode } from "react";
import { BandPicture } from "./BandPicture";
import { StageGlass } from "./StageGlass";
import { StagebookLogo } from "./StagebookLogo";

/** The picture at the top of a guest page: whose page it is, what it is about, and the one thing to do. */
export function GuestStage({ picture, label, title, children, actions }: {
  /** The band the page is about, if any. */
  picture?: string;
  label?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="today-stage guest-stage">
      <BandPicture picture={picture} />
      <div className="guest-top">
        <StageGlass picture={picture} className="guest-brand"><StagebookLogo /></StageGlass>
        {label && <StageGlass picture={picture} className="stage-when">{label}</StageGlass>}
      </div>
      <StageGlass picture={picture} className="stage-panel">
        <div><h1>{title}</h1>{children}</div>
        {actions && <div className="stage-actions">{actions}</div>}
      </StageGlass>
    </header>
  );
}
