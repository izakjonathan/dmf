const kept = new Map<string, unknown>();

/** The last answers for the Dashboard and Reports, so going back to them shows the numbers at once while they are asked for again. */
export const keptResult = (query: string) => kept.get(query);
export const keepResult = (query: string, value: unknown) => { kept.set(query, value); };
export const forgetResult = (query: string) => { kept.delete(query); };
/** Signing out leaves none behind. */
export const forgetResults = () => kept.clear();
