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
      <rect width="34" height="34" rx="10" fill="currentColor" />
      <path
        d="M10 19v-4m5 8V11m5 15V8m5 13v-8"
        fill="none"
        stroke="var(--mark-line, white)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function StageWave() {
  return (
    <svg
      className="stage-wave"
      aria-hidden="true"
      width="430"
      height="240"
      viewBox="0 0 430 240"
      fill="none"
    >
      {Array.from({ length: 42 }, (_, i) => {
        const height =
          12 +
          Math.abs(Math.sin(i * 0.53)) *
            (18 + 158 * Math.sin((i / 41) * Math.PI) ** 2);
        return (
          <path
            key={i}
            d={`M${8 + 10 * i} ${120 - height / 2}v${height}`}
            opacity={0.28 + i / 65}
          />
        );
      })}
    </svg>
  );
}
