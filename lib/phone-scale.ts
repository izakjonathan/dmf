/** How large pages are when a phone opens Stagebook from its home screen. A 390 px wide phone then lays the page out as if it were 520 px wide. */
export const phoneScale = 0.75;

/**
 * Runs before the page is drawn. In a browser every page keeps its normal size; opened from the home screen of a phone it is smaller.
 * Only the phone knows how it was opened, so the server cannot decide this. It adds a second viewport tag, and the last one counts:
 * React looks up its own tag by its content, so that one must not be changed. Android tablets leave out "Mobile", and an iPad is no iPhone.
 */
export const homeScreenSize = `if((navigator.standalone||matchMedia("(display-mode: standalone)").matches)&&/iPhone|iPod|Android.+Mobile/.test(navigator.userAgent)){var m=document.createElement("meta");m.name="viewport";m.content="width=device-width, initial-scale=${phoneScale}, maximum-scale=${phoneScale}, viewport-fit=cover";document.head.appendChild(m)}`;
