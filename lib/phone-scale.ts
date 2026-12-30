/** The sizes someone can choose on a phone. At 0.75 a 390 px wide phone lays the page out as if it were 520 px wide. */
export const phoneSizes = { small: 0.75, medium: 0.875, large: 1 } as const;
export type PhoneSize = keyof typeof phoneSizes;

const phone = /iPhone|iPod|Android.+Mobile/;
const key = "stagebook-size";

// Android tablets leave out "Mobile", and an iPad is no iPhone. Only the phone knows how Stagebook was opened.
export const onPhone = () => phone.test(navigator.userAgent);
const fromHomeScreen = () => (navigator as Navigator & { standalone?: boolean }).standalone || matchMedia("(display-mode: standalone)").matches;
/** The browser and the home screen each remember their own size. Until one is chosen a browser is large and the home screen small. */
const place = () => fromHomeScreen() ? { key: key + "-app", first: "small" as const } : { key, first: "large" as const };

export function readPhoneSize(): PhoneSize {
  const { key, first } = place();
  try {
    const saved = localStorage.getItem(key);
    return saved && Object.hasOwn(phoneSizes, saved) ? saved as PhoneSize : first;
  } catch {
    return first;
  }
}

/** The size is set before a page is drawn, so the page opens again. It stays where it was. */
export function choosePhoneSize(size: PhoneSize) {
  try { localStorage.setItem(place().key, size); } catch { return; }
  location.reload();
}

/**
 * Runs before the page is drawn, on every page. It adds a second viewport tag, and the last one counts:
 * React looks up its own tag by its content, so that one must not be changed. At the large size there is nothing to add.
 */
export const phoneSizeScript = `if(${phone}.test(navigator.userAgent)){var a=navigator.standalone||matchMedia("(display-mode: standalone)").matches,s=null;try{s=localStorage.getItem(a?"${key}-app":"${key}")}catch(e){}var z=${JSON.stringify(phoneSizes)}[s]||(a?${phoneSizes.small}:${phoneSizes.large});if(z<1){var m=document.createElement("meta");m.name="viewport";m.content="width=device-width, initial-scale="+z+", maximum-scale="+z+", viewport-fit=cover";document.head.appendChild(m)}}`;
