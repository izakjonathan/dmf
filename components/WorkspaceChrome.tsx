import type { ReactNode } from "react";

const icons = {
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2" />
    </>
  ),
  wallet: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M3 10h18m-13 5h3" />
    </>
  ),
  file: (
    <>
      <path d="M13 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9Zm0 0v6h6M9 13h6m-6 4h6" />
    </>
  ),
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1" />
    </>
  ),
  chart: <path d="M4 4v15a1 1 0 0 0 1 1h16M9 16v-4m5 4V8m5 8V5" />,
  settings: (
    <>
      <path d="M5 4v5m0 4v7m7-16v9m0 4v3m7-16v2m0 4v10M3 9h4m3 8h4m3-11h4" />
      <circle cx="5" cy="11" r="2" />
      <circle cx="12" cy="15" r="2" />
      <circle cx="19" cy="8" r="2" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3a9 9 0 0 0 0 18h1a2 2 0 0 0 1.5-3.3c-.9-1-.2-2.7 1.2-2.7H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z" />
      <path strokeWidth="2.4" d="M7.5 11h0m3-4h0m4.5.5h0m2.5 4h0" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  logout: (
    <path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5m5-12 4 4-4 4m-6-4h10" />
  ),
  close: <path d="m6 6 12 12M18 6 6 18" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="m15 15 4 4" />
    </>
  ),
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
} satisfies Record<string, ReactNode>;

export function WorkspaceIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}

export function Brand() {
  return (
    <a className="brand" href="/">
      <StageMark /> <span>Stagebook</span>
    </a>
  );
}

function StageMark() {
  return (
    <svg
      className="stage-mark"
      aria-hidden="true"
      width="34"
      height="34"
      viewBox="0 0 34 34"
    >
      <path d="M2 32V2h15a8.5 8.5 0 0 1 4.8 15.5A7.5 7.5 0 0 1 19 32H2Zm6-18h9a3 3 0 1 0 0-6H8v6Zm0 12h11a2.8 2.8 0 1 0 0-5.6H8V26Z" fill="currentColor" />
      <path d="M28 0v34" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function DeskHeader({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={className ? `desk-page-heading ${className}` : "desk-page-heading"}>
      <h1 className="desk-heading">{title}</h1>
      {children}
      {description && <p className="desk-page-description">{description}</p>}
    </header>
  );
}

export function PressArtwork() {
  return (
    <div className="press-artwork" aria-hidden="true">
      <div className="bento-poster-main"><span>STAGEBOOK / LIVE MUSIC</span>From booking<br />to encore.</div>
      <div className="bento-poster-cell"><span>01</span>Plan the night</div>
      <div className="bento-poster-cell"><span>02</span>Close the show</div>
    </div>
  );
}
