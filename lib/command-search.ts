export type CommandGroup = "Actions" | "Pages" | "Bookings" | "Musicians" | "Show me how";
export type CommandItem = {
  id: string;
  group: CommandGroup;
  label: string;
  hint?: string;
  keywords?: string;
};

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const groupOrder: CommandGroup[] = ["Actions", "Pages", "Bookings", "Musicians", "Show me how"];

function score(item: CommandItem, tokens: string[]) {
  const label = fold(item.label);
  const rest = fold([item.hint, item.keywords].filter(Boolean).join(" "));
  let total = 0;
  for (const token of tokens) {
    if (label.startsWith(token)) total += 100;
    else if (label.split(/[\s·/-]+/).some((word) => word.startsWith(token))) total += 70;
    else if (label.includes(token)) total += 40;
    else if (rest.includes(token)) total += 20;
    else return 0;
  }
  return total;
}

/**
 * Ranks commands for a palette query. Every word of the query must match somewhere;
 * label prefixes beat word starts beat substrings beat hint/keyword hits. With an
 * empty query only actions and pages are listed. Results keep the group order.
 */
export function rankCommands(items: readonly CommandItem[], query: string, perGroup = 6): CommandItem[] {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  const ranked = tokens.length
    ? items.map((item) => ({ item, value: score(item, tokens) })).filter((entry) => entry.value > 0)
    : items.filter((item) => item.group === "Actions" || item.group === "Pages").map((item) => ({ item, value: 1 }));
  return groupOrder.flatMap((group) =>
    ranked.filter((entry) => entry.item.group === group)
      .sort((a, b) => b.value - a.value || a.item.label.localeCompare(b.item.label))
      .slice(0, perGroup).map((entry) => entry.item));
}
