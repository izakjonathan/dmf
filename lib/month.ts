/** The days of a month such as “2027-01” in whole weeks, Monday first, with the days around it that fill the weeks. */
export function monthCells(month: string) {
  const first = new Date(month + "-01T12:00:00Z");
  const year = first.getUTCFullYear(), index = first.getUTCMonth();
  const lead = (first.getUTCDay() + 6) % 7, days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, cell) => {
    const date = new Date(Date.UTC(year, index, cell - lead + 1, 12));
    return { iso: date.toISOString().slice(0, 10), inMonth: date.getUTCMonth() === index, n: date.getUTCDate() };
  });
}
