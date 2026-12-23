import type { ReactNode } from "react";
import { BandPicture } from "./BandPicture";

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
        <strong className="desk-glass guest-brand">stagebook<span>.</span></strong>
        {label && <p className="stage-when desk-glass">{label}</p>}
      </div>
      <div className="stage-panel desk-glass">
        <div><h1>{title}</h1>{children}</div>
        {actions && <div className="stage-actions">{actions}</div>}
      </div>
    </header>
  );
}
