export const draftKey = "stagebook-calm-booking-draft";
/** Signing out leaves nothing about a band in this tab: not the unfinished booking, and not what was copied for a payment. */
export function clearBookingDraft() {
  try {
    for (const key of Object.keys(sessionStorage)) if (key === draftKey || key.startsWith("stagebook-copied:")) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}
/** Puts a date in the next New booking, and keeps anything already typed there. */
export function startBookingOn(date: string) {
  try { sessionStorage.setItem(draftKey, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(draftKey) || "{}"), date })); } catch { /* storage unavailable */ }
}
