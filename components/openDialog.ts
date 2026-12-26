const scrolls = (element: Element) => {
  const { overflowX, overflowY } = getComputedStyle(element);
  const own = (value: string) => value === "auto" || value === "scroll";
  return (own(overflowY) && element.scrollHeight > element.clientHeight) || (own(overflowX) && element.scrollWidth > element.clientWidth);
};

// An iPhone hands a swipe to the page behind when nothing in the window can scroll. Two fingers still zoom.
function keepPageStill(event: TouchEvent) {
  if (!event.cancelable || event.touches?.length > 1) return;
  if (event.target instanceof HTMLInputElement && event.target.type === "range") return;
  const dialog = event.currentTarget as HTMLElement;
  for (let element = event.target as Element | null; element; element = element.parentElement) {
    if (scrolls(element)) return;
    if (element === dialog) break;
  }
  event.preventDefault();
}

/** Lets a window leave from where it is, and then calls "done", which takes it away. */
export function leaveDialog(dialog: HTMLDialogElement | null, done: () => void) {
  if (dialog?.inert) return;
  if (!dialog?.open || !dialog.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) { done(); return; }
  const { opacity, translate } = getComputedStyle(dialog), from = { opacity, translate };
  for (const animation of dialog.getAnimations()) animation.cancel();
  dialog.inert = true;
  // A second Escape makes the browser close the window at once, so whichever comes first counts.
  let left = false;
  const leave = () => { if (!left) { left = true; done(); } };
  dialog.addEventListener("close", leave, { once: true });
  dialog.animate([from, { opacity: 0, translate: "0 12px" }], { duration: 180, easing: getComputedStyle(dialog).getPropertyValue("--calm-glide").trim() || "ease-out", fill: "forwards" }).onfinish = leave;
}

/** Opens a window over the page. The page behind stays where it is until the window closes; foundation.css has the other half. */
export function openDialog(dialog: HTMLDialogElement) {
  dialog.addEventListener("touchmove", keepPageStill, { passive: false });
  dialog.showModal();
}
