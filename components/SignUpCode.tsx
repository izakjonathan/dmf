"use client";

import { useState } from "react";
import { qrCode } from "@/lib/qr-code";

const edge = 4; // the light border a camera needs

/** The musician sign-up link as a code: one phone shows it, the others scan it. Only for this shared link, never for a private one. */
export function SignUpCode({ path }: { path: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="sign-up-code" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{open ? "Hide the code" : "Show a code to scan"}</summary>
      {open && <Code address={new URL(path, location.origin).href} />}
    </details>
  );
}

function Code({ address }: { address: string }) {
  const rows = qrCode(address), size = rows.length + edge * 2;
  const squares = rows.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + edge} ${y + edge}h1v1h-1z` : "")).join("");
  return <div>
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Code for the musician sign-up link" shapeRendering="crispEdges"><path d={squares} /></svg>
    <p>Each musician points their phone’s camera at the code and adds their own details.</p>
  </div>;
}
