import type { ReactNode } from "react";
import { StagebookLogo } from "@/components/StagebookLogo";
import { ViewportTheme } from "@/components/ViewportTheme";
import { signOutWorkbook } from "./workbook-actions";

/** The frame for the artist directory, which is a page of its own. */
export function DirectoryFrame({ children }: { children: ReactNode }) {
  return (
    <div className="shell workspace-shell control-desk calm-desk directory-desk">
      <ViewportTheme />
      <a className="workspace-skip" href="#workspace-content">Skip to content</a>
      <div className="status-strip" aria-hidden="true" />
      <header className="calm-bar">
        <strong className="calm-brand"><StagebookLogo /></strong>
        <span />
        <div className="calm-bar-actions">
          <form action={signOutWorkbook}><button className="directory-out">Sign out</button></form>
          <a className="calm-primary calm-back-link" href="/">Back</a>
        </div>
      </header>
      <main className="main" id="workspace-content" tabIndex={-1}>
        <div className="control-desk-pagehead"><h1>Artist directory</h1></div>
        <section className="content">{children}</section>
      </main>
    </div>
  );
}
