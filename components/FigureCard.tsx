import type { ReactNode } from "react";

const icons = {
  left: <path d="M4 7.5h14a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm0 0L15 4v3.5M20 11.5h-4a2 2 0 0 0 0 4.5h4" />,
  ticket: <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4Zm10 .5v1.6m0 2.1v1.6m0 2.1v1.6" />,
  bar: <path d="M7 4h10l-.8 6.2a4.2 4.2 0 0 1-8.4 0ZM12 14.5V20m-3.5 0h7M7.3 8h9.4" />,
  musician: <path d="M9 17.5V6l10-2v11.5M9 9.5l10-2M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm10-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" />,
  done: <path d="m6 12.5 4 4 8-9" />,
};

export type Figure = { label: string; value: ReactNode; unit?: string };

/** A thin ring with an icon in it. The bright part is the share. */
function Ring({ part, icon }: { part: number; icon: keyof typeof icons }) {
  const share = Math.round(Math.max(0, Math.min(1, part || 0)) * 100);
  return <svg className="figure-ring" viewBox="0 0 56 56" fill="none" stroke="currentColor" aria-hidden="true">
    <circle cx="28" cy="28" r="26.5" opacity="0.28" />
    {share > 0 && <circle className="figure-part" cx="28" cy="28" r="26.5" strokeWidth="2.5" strokeLinecap="round" pathLength="100" strokeDasharray={`${share} 100`} />}
    <g transform="translate(17 17) scale(0.9167)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{icons[icon]}</g>
  </svg>;
}

/** What it is about beside a ring, and one or two large figures under it. */
export function FigureCard({ face, icon, part, title, text, figures, className = "", live, children }: {
  face: "blue" | "warm" | "dusk" | "plain"; icon: keyof typeof icons; part: number; title: string; text?: string; figures: Figure[]; className?: string; live?: boolean; children?: ReactNode;
}) {
  return <section className={"figure-card light-card " + className} data-face={face} aria-label={title}>
    <header><Ring part={part} icon={icon} /><div><h2>{title}</h2>{text && <p role={live ? "status" : undefined}>{text}</p>}</div></header>
    <dl>{figures.map(({ label, value, unit }) => <div key={label}><dt>{label}</dt><dd>{value}{unit && <i> {unit}</i>}</dd></div>)}</dl>
    {children}
  </section>;
}
