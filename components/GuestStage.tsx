import type { ReactNode } from "react";
import { StageArt, type StageScene } from "./StageArt";

/** The picture at the top of a guest page: whose page it is, what it is about, and the one thing to do. */
export function GuestStage({ scene, label, title, children, actions }: {
  scene: StageScene;
  label?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="today-stage guest-stage">
      <StageArt scene={scene} />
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
