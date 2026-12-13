export type SortDir = "asc" | "desc";

export function sortRows<T>(
  rows: readonly T[],
  key: string,
  dir: SortDir,
  accessors: Record<string, (row: T) => string | number>,
): T[] {
  const get = accessors[key];
  if (!get) return [...rows];
  const sign = dir === "desc" ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const x = get(a.row);
      const y = get(b.row);
      const order = typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y), "en", { sensitivity: "base", numeric: true });
      return sign * order || a.index - b.index;
    })
    .map(({ row }) => row);
}

/** Read `prefix`-namespaced table state from a query string. Unknown or invalid values fall back. */
export function readTableState(
  search: string,
  prefix: string,
  allowed: { filters: readonly string[]; sorts: readonly string[] },
) {
  const params = new URLSearchParams(search);
  const filter = params.get(prefix + "f") ?? "";
  const sort = params.get(prefix + "s") ?? "";
  const dir = params.get(prefix + "d");
  return {
    filter: allowed.filters.includes(filter) ? filter : "",
    sort: allowed.sorts.includes(sort) ? sort : "",
    dir: (dir === "desc" ? "desc" : dir === "asc" ? "asc" : "") as SortDir | "",
    selected: (params.get(prefix + "i") ?? "").slice(0, 100),
  };
}

/** Return a new query string with `prefix` keys replaced; empty values are removed. Other params are kept. */
export function writeTableState(
  search: string,
  prefix: string,
  state: { filter?: string; sort?: string; dir?: string; selected?: string },
) {
  const params = new URLSearchParams(search);
  const set = (suffix: string, value?: string) => {
    if (value) params.set(prefix + suffix, value);
    else params.delete(prefix + suffix);
  };
  set("f", state.filter);
  set("s", state.sort);
  set("d", state.dir);
  set("i", state.selected);
  const text = params.toString();
  return text ? "?" + text : "";
}
