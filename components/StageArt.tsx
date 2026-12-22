import type { ReactNode } from "react";

export type StageScene = "today" | "booking" | "calendar" | "payments" | "contract" | "door" | "people" | "venue" | "bars";

/** Every page has its own picture, built from the same few shapes: circles, one beam and an orange spot. */
const scenes: Record<StageScene, { box: string; shapes: ReactNode }> = {
  today: { box: "0 0 790 372", shapes: <>
    <circle className="stage-wash" cx="560" cy="170" r="330" />
    <circle className="stage-glow" cx="560" cy="170" r="235" />
    <circle className="stage-deep" cx="560" cy="170" r="145" />
    <circle className="stage-spot" cx="560" cy="170" r="66" />
    <path className="stage-beam" d="M60 520 455 60l70 60L130 580Z" />
    <circle className="stage-spot" cx="120" cy="330" r="92" />
  </> },
  booking: { box: "0 0 560 330", shapes: <>
    <circle className="stage-wash" cx="390" cy="130" r="270" />
    <circle className="stage-glow" cx="390" cy="130" r="185" />
    <circle className="stage-deep" cx="390" cy="130" r="112" />
    <circle className="stage-spot" cx="390" cy="130" r="50" />
    <path className="stage-beam" d="M-40 330 300 40l44 52L4 382Z" />
  </> },
  // Rows of discs, like the days of a month, with one night lit.
  calendar: { box: "0 0 440 460", shapes: <>
    <path className="stage-wash" d="M0 0h440v147H0z" />
    <circle className="stage-glow" cx="73" cy="73" r="73" /><circle className="stage-deep" cx="220" cy="73" r="73" /><path className="stage-glow" d="M293 0h147a147 147 0 0 1-147 147Z" />
    <path className="stage-deep" d="M0 147a147 147 0 0 1 147 147H0Z" /><circle className="stage-spot" cx="220" cy="220" r="73" /><circle className="stage-glow" cx="367" cy="220" r="73" />
    <circle className="stage-wash" cx="73" cy="367" r="73" /><path className="stage-beam" d="M147 294h146v146a146 146 0 0 1-146-146Z" /><circle className="stage-deep" cx="367" cy="367" r="73" />
  </> },
  // A stack of coins and the beam that crosses it.
  payments: { box: "0 0 560 480", shapes: <>
    <circle className="stage-wash" cx="330" cy="330" r="330" />
    <circle className="stage-deep" cx="150" cy="190" r="150" />
    <circle className="stage-glow" cx="285" cy="165" r="150" />
    <circle className="stage-spot" cx="425" cy="140" r="104" />
    <path className="stage-beam" d="M-60 430 330 40l50 50L-10 480Z" />
  </> },
  // Two parties meeting, and the stroke of a pen.
  contract: { box: "0 0 560 420", shapes: <>
    <circle className="stage-wash" cx="280" cy="150" r="300" />
    <circle className="stage-deep" cx="205" cy="150" r="135" />
    <circle className="stage-glow" cx="365" cy="150" r="135" />
    <path className="stage-spot" d="M285 41.500a135 135 0 0 1 0 217a135 135 0 0 1 0-217Z" />
    <path className="stage-beam" d="M330 360 560 60l40 32L370 392l-52 20Z" />
  </> },
  // A crowd: heads and shoulders in rows.
  people: { box: "0 0 560 330", shapes: <>
    <path className="stage-wash" d="M0 0h560v240H0z" />
    <circle className="stage-glow" cx="93" cy="74" r="56" /><path className="stage-glow" d="M0 240a93 93 0 0 1 187 0Z" />
    <circle className="stage-spot" cx="280" cy="74" r="56" /><path className="stage-beam" d="M187 240a93 93 0 0 1 186 0Z" />
    <circle className="stage-deep" cx="467" cy="74" r="56" /><path className="stage-deep" d="M373 240a93 93 0 0 1 187 0Z" />
    <circle className="stage-deep" cx="187" cy="314" r="56" /><path className="stage-deep" d="M93 480a93 93 0 0 1 187 0Z" />
    <circle className="stage-glow" cx="373" cy="314" r="56" /><path className="stage-glow" d="M280 480a93 93 0 0 1 187 0Z" />
  </> },
  // The room: an arch, a curtain and the light over the stage.
  venue: { box: "0 0 560 560", shapes: <>
    <path className="stage-wash" d="M40 560V280a240 240 0 0 1 480 0v280Z" />
    <path className="stage-glow" d="M110 560V280a170 170 0 0 1 340 0v280Z" />
    <path className="stage-deep" d="M180 560V280a100 100 0 0 1 200 0v280Z" />
    <circle className="stage-spot" cx="280" cy="262" r="54" />
    <path className="stage-beam" d="M280 316 420 560H140Z" />
  </> },
  // Sums per period, as columns.
  bars: { box: "0 0 560 420", shapes: <>
    <path className="stage-wash" d="M0 420V260a70 70 0 0 1 140 0v160Z" />
    <path className="stage-deep" d="M140 420V190a70 70 0 0 1 140 0v230Z" />
    <path className="stage-glow" d="M280 420V120a70 70 0 0 1 140 0v300Z" />
    <path className="stage-beam" d="M420 420V220a70 70 0 0 1 140 0v200Z" />
    <circle className="stage-spot" cx="210" cy="70" r="52" />
  </> },
  door: { box: "0 0 800 900", shapes: <>
    <circle className="stage-wash" cx="520" cy="330" r="560" />
    <circle className="stage-glow" cx="520" cy="330" r="390" />
    <circle className="stage-deep" cx="520" cy="330" r="245" />
    <circle className="stage-spot" cx="520" cy="330" r="110" />
    <path className="stage-beam" d="M-160 1010 350 170l120 72L-40 1082Z" />
    <circle className="stage-spot" cx="90" cy="800" r="150" />
  </> },
};

export function StageArt({ scene = "today", turn = 0 }: { scene?: StageScene; turn?: number }) {
  const { box, shapes } = scenes[scene];
  return <span className="stage-frame" aria-hidden="true">
    <svg className="stage-art" data-turn={turn % 3 || undefined} viewBox={box} preserveAspectRatio="xMidYMid slice">{shapes}</svg>
  </span>;
}
