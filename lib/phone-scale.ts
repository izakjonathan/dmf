/** How large pages are on a phone. A 390 px wide phone lays the page out as if it were 520 px wide. */
export const phoneScale = 0.75;

/** A phone, not a tablet: Android tablets leave out "Mobile", and an iPad says it is a Mac or an iPad. */
export const isPhone = (userAgent: string | null) => /iPhone|iPod|Android.+Mobile/.test(userAgent ?? "");
