"use client";

import { useState } from "react";

/** A short confirmation at the bottom of the page. It keeps its words while it leaves, and stays in the page so it can. */
export default function Toast({ message }: { message: string }) {
  const [shown, setShown] = useState(message);
  if (message && message !== shown) setShown(message);
  return <div className="toast" role="status" data-open={message ? "" : undefined}
    onTransitionEnd={() => { if (!message) setShown(""); }}>{shown}</div>;
}
