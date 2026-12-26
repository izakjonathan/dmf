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

/** Opens a window over the page. The page behind stays where it is until the window closes; foundation.css has the other half. */
export function openDialog(dialog: HTMLDialogElement) {
  dialog.addEventListener("touchmove", keepPageStill, { passive: false });
  dialog.showModal();
}
