import type { ReactNode } from "react";

/** Common production record: time, performance identity and the next cue.
 * Context controls type scale, never the meaning or order of the fields. */
export function PerformanceIdentity({ name, meta }: { name: string; meta?: ReactNode }) {
  return <span className="score-identity"><strong className="score-act">{name}</strong>{meta && <span className="score-meta">{meta}</span>}</span>;
}

export function ScoreArrow() {
  return <svg className="score-arrow" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20 20 4M8 4h12v12" /></svg>;
}

export function PerformanceScore({ name, start, end, meta, cue, onOpen, cancelled }: {
  name: string; start?: string; end?: string; meta?: ReactNode; cue: ReactNode; onOpen: () => void; cancelled?: boolean;
}) {
  return <button type="button" className="score-performance" data-cancelled={cancelled || undefined} onClick={onOpen}>
    <span className="score-clock"><b>{start || "TBC"}</b>{end && end !== start && <small>— {end}</small>}</span>
    <PerformanceIdentity name={name} meta={meta} />
    <span className="score-cue">{cue}<ScoreArrow /></span>
  </button>;
}
