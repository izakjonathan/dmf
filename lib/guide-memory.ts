/** What this device remembers about the guides. */
export const read = (key: string): string[] => { try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } };
export const write = (key: string, value: string[]) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };
