import { isIsoDate } from "./civil-date.ts";
import type { CopenhagenCase, SettlementPeriod } from "./copenhagen-settlement.ts";
import type { Workspace } from "./model.ts";

/**
 * The concert programme Copenhagen Municipality asks for with the half-year return:
 * every concert held in the period, from the booking register. Written in Danish
 * because it is attached to the municipality's Danish form.
 */

export type ProgrammeRow = {
  date: string;
  time: string;
  act: string;
  musicians: number;
  ticketPrice: string;
  clips: number | null;
};

const weekday = new Intl.DateTimeFormat("da-DK", { weekday: "long", timeZone: "UTC" });
const dkk = new Intl.NumberFormat("da-DK", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function price(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "";
  return value === 0 ? "Gratis" : dkk.format(value) + " kr.";
}

export function programmeRows(state: Pick<Workspace, "bookings">, year: string, period: SettlementPeriod, grant?: CopenhagenCase): ProgrammeRow[] {
  return (state.bookings ?? [])
    .filter(booking => isIsoDate(booking.date) && booking.date.startsWith(year + "-") &&
      (period === "annual" || booking.date.slice(5, 7) < "07") &&
      booking.confirmedAt && !booking.cancelled && !booking.sourceError && !/^\s*\[test\]/i.test(booking.act))
    .map(booking => {
      const times = booking.performance ?? booking.slot;
      return {
        date: booking.date,
        time: times ? `${times.start}–${times.end}` : "",
        act: booking.act,
        musicians: booking.members.filter(member => member.attendance === "played").length,
        ticketPrice: price(booking.operations?.ticketPrice),
        clips: grant?.concerts[booking.id]?.usedClips ?? null,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.act.localeCompare(b.act));
}

const escape = (value: string) => value.replace(/[&<>"']/g, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

const danishDate = (date: string) => date.split("-").reverse().join(".");

export function programmeHtml({ venue, address, year, period, caseNumber, rows }: {
  venue: string; address: string; year: string; period: SettlementPeriod; caseNumber?: string; rows: ProgrammeRow[];
}) {
  const label = period === "first-half" ? `1. halvår ${year}` : `${year}`;
  const title = `Koncertprogram ${label} – ${venue}`;
  const clips = rows.reduce((sum, row) => sum + (row.clips ?? 0), 0);
  const body = rows.map(row => `<tr>
  <td>${escape(weekday.format(new Date(row.date + "T12:00:00Z")))} ${danishDate(row.date)}</td>
  <td>${escape(row.time)}</td>
  <td>${escape(row.act)}</td>
  <td class="n">${row.musicians || ""}</td>
  <td class="n">${escape(row.ticketPrice)}</td>
  <td class="n">${row.clips ?? ""}</td>
</tr>`).join("\n");
  return `<!DOCTYPE html>
<html lang="da">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font: 11pt/1.45 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 32px auto; max-width: 900px; padding: 0 20px; }
  h1 { font-size: 18pt; margin: 0 0 4px; }
  .meta { color: #555; margin: 0 0 20px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #ddd; vertical-align: top; }
  th { font-size: 9pt; color: #555; font-weight: 600; border-bottom: 1.5px solid #111; }
  td.n, th.n { text-align: right; white-space: nowrap; }
  tbody td:first-child { white-space: nowrap; text-transform: capitalize; }
  tfoot td { font-weight: 600; border-bottom: 0; }
  .print { margin: 0 0 20px; font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid #111; background: #fff; cursor: pointer; }
  @media print { .print { display: none; } body { margin: 0; max-width: none; padding: 0; } }
</style>
</head>
<body>
<button class="print" onclick="window.print()">Udskriv eller gem som PDF</button>
<h1>${escape(title)}</h1>
<p class="meta">${[escape(venue), escape(address), caseNumber ? "Sagsnummer " + escape(caseNumber) : ""].filter(Boolean).join(" · ")}</p>
<table>
<thead><tr><th>Dato</th><th>Tid</th><th>Kunstner / band</th><th class="n">Musikere</th><th class="n">Billetpris</th><th class="n">Klip</th></tr></thead>
<tbody>
${body || '<tr><td colspan="6">Ingen afholdte koncerter i perioden.</td></tr>'}
</tbody>
<tfoot><tr><td colspan="3">${rows.length} ${rows.length === 1 ? "koncert" : "koncerter"}</td><td class="n">${rows.reduce((sum, row) => sum + row.musicians, 0)}</td><td></td><td class="n">${clips || ""}</td></tr></tfoot>
</table>
</body>
</html>
`;
}
