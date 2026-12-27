/** Danish netbanks show the musician at most 20 characters with a transfer. */
export const payMessageLimit = 20;

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The text to the musician: the act, shortened when it has to be, and the night, such as "Copper Street 19 Dec". */
export function payMessage(act: string, date: string) {
  const night = /^\d{4}-\d{2}-\d{2}$/.test(date) ? " " + dayMonth.format(new Date(date + "T12:00:00Z")) : "";
  const clean = act.replace(/[^\p{L}\p{N} &'().,+/-]/gu, "").replace(/\s+/g, " ").trim();
  const room = payMessageLimit - night.length;
  let name = clean.slice(0, room);
  // Never half a word, unless that would leave next to nothing.
  if (clean.length > room && clean[room] !== " " && name.lastIndexOf(" ") >= 5) name = name.slice(0, name.lastIndexOf(" "));
  return (name.trimEnd() + night).trim();
}
