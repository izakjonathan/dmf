import type { ReactNode } from "react";
import { signOutWorkbook } from "./workbook-actions";

/** The frame for the artist directory, which is a page of its own. */
export function DirectoryFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="shell workspace-shell control-desk calm-desk directory-desk taste">
      <div className="status-strip" aria-hidden="true" />
      <header className="calm-bar">
        <strong className="calm-brand">stagebook<span>.</span></strong>
        <span />
        <div className="calm-bar-actions">
          <form action={signOutWorkbook}><button className="directory-out">Sign out</button></form>
          <a className="calm-primary calm-back-link" href="/">Back</a>
        </div>
      </header>
      <main className="main">
        <div className="control-desk-pagehead"><h1>{title}</h1></div>
        <section className="content">{children}</section>
      </main>
    </div>
  );
}
