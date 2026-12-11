import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { copenhagenWorkbookData, SettlementPeriod } from "./copenhagen-settlement.ts";

const firstConcert = 9;
const templateDirectory = join(process.cwd(), "lib", "report-templates");
const sourceFiles = {
  "first-half": "copenhagen-half-year.xlsx",
  annual: "copenhagen-final-settlement.xlsx",
} as const;

const cellPattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
const rowPattern = /<row\b[^>]*\br="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g;
type Cell = string | number | null | { formula: string; cache: string | number };

function xmlText(value: string) {
  return value
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, "")
    .replace(/_x[\da-f]{4}_/gi, match => "_x005F_" + match.slice(1))
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function styleOf(row: string, address: string) {
  for (const [, attributes] of row.matchAll(cellPattern)) {
    if (attributes.includes(` r="${address}"`)) return attributes.match(/\bs="(\d+)"/)?.[1];
  }
}

function editRow(row: string, values: Record<string, Cell>, styles: Record<string, string> = {}) {
  const found = new Set<string>();
  const result = row.replace(cellPattern, (cell: string, attributes: string) => {
    const address = attributes.match(/\br="([A-Z]+)\d+"/)?.[1];
    if (!address || !Object.hasOwn(values, address)) return cell;
    found.add(address);
    const value = values[address];
    const style = styles[address];
    const base = (style ? attributes.replace(/\ss="\d+"/, "") + ` s="${style}"` : attributes)
      .replace(/\st="[^"]+"/, "");
    if (value === null) return `<c${base}/>`;
    if (typeof value === "number") return `<c${base}><v>${value}</v></c>`;
    if (typeof value === "string") return `<c${base} t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
    const type = typeof value.cache === "string" ? ' t="str"' : "";
    return `<c${base}${type}><f>${xmlText(value.formula)}</f><v>${xmlText(String(value.cache))}</v></c>`;
  });
  if (found.size !== Object.keys(values).length) throw Error("The Copenhagen template is missing an expected cell.");
  return result;
}

function moveRows(xml: string, at: number, offset: number) {
  if (!offset) return xml;
  return xml.replace(/\b(r|ref|sqref|activeCell)="([^"]+)"/g, (original, attribute: string, reference: string) => {
    if (!/^(?:[A-Z]*\d+)(?::[A-Z]+\d+)?(?: [A-Z]+\d+)*$/.test(reference)) return original;
    return `${attribute}="${reference.replace(/([A-Z]*)(\d+)/g, (_, column: string, digits: string) =>
      column + (Number(digits) >= at ? Number(digits) + offset : digits))}"`;
  });
}

function numberStyles(styles: string, mainRow: string, totalRow: string, originalTotal: number) {
  const block = styles.match(/<cellXfs count="(\d+)">([\s\S]*?)<\/cellXfs>/);
  if (!block) throw Error("The Copenhagen template has no cell styles.");
  const formats = block[2].match(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g) ?? [];
  if (formats.length !== Number(block[1])) throw Error("The Copenhagen template cell style count changed.");
  const ids = new Map<string, string>();
  const copies: string[] = [];
  const decimalStyles = (row: string, rowNumber: number) => Object.fromEntries([..."CDEGH"].map(column => {
    const original = styleOf(row, column + rowNumber);
    if (!original || !formats[Number(original)]) throw Error("The Copenhagen template is missing a number style.");
    if (!ids.has(original)) {
      ids.set(original, String(formats.length + copies.length));
      copies.push(formats[Number(original)]
        .replace(/numFmtId="\d+"/, 'numFmtId="4"')
        .replace(/\sapplyNumberFormat="[^"]+"/, "")
        .replace("<xf ", '<xf applyNumberFormat="1" '));
    }
    return [column, ids.get(original)!];
  }));
  const columns = decimalStyles(mainRow, firstConcert);
  const totals = decimalStyles(totalRow, originalTotal);
  return {
    columns, totals,
    xml: styles.replace(block[0], `<cellXfs count="${formats.length + copies.length}">${block[2]}${copies.join("")}</cellXfs>`),
  };
}

function workbookRows(data: ReturnType<typeof copenhagenWorkbookData>, sheet: string, styles: string) {
  const half = data.period === "first-half";
  const insertion = half ? 25 : 33;
  const appended = Math.max(0, data.concerts.length - (insertion - firstConcert));
  const originalTotal = half ? 25 : 34;
  const totalsRow = originalTotal + appended;
  const original = new Map([...sheet.matchAll(rowPattern)].map(match => [Number(match[1]), match[0]]));
  const first = original.get(firstConcert);
  const dateStyle = styleOf(half ? original.get(10) ?? "" : first ?? "", half ? "A10" : "A9");
  if (!first || !dateStyle || !original.has(insertion)) throw Error("The Copenhagen template has an unexpected concert area.");
  const formats = numberStyles(styles, first, original.get(originalTotal) ?? "", originalTotal);

  const grant = data.grant;
  const dkk = (value: number | null) => value === null ? null : value / 100;
  const changes = new Map<number, Record<string, Cell>>(half ? [
    [3, { B: "1. halvår " + grant.year }], [4, { B: grant.caseNumber }], [5, { B: grant.venueName }],
  ] : [
    [3, { A: "Afregningsår " + grant.year }], [5, { C: grant.venueName }],
    [6, { C: grant.projectLead || null }], [7, { C: grant.caseNumber }],
    [36 + appended, { F: dkk(grant.grantPaidMinor) }],
    [37 + appended, { F: dkk(grant.overpaymentMinor) }],
    [40 + appended, { F: grant.genderClips.men, G: grant.genderClips.women, H: grant.genderClips.nonBinary }],
    [43 + appended, { F: grant.declarations.selfPaid }],
    [44 + appended, { F: grant.declarations.tariff }],
    [45 + appended, { F: grant.declarations.chargedAdmission }],
  ]);

  const totals = data.concerts.reduce((sum, concert) => ({
    C: sum.C + concert.ticketPriceMinor,
    D: sum.D + concert.entranceIncomeMinor,
    E: sum.E + concert.paidHonorariaMinor,
    F: sum.F + concert.musicians,
    G: sum.G + Math.round(concert.usedClips * 100),
    H: sum.H + concert.paidHonorariaMinor / concert.musicians,
  }), { C: 0, D: 0, E: 0, F: 0, G: 0, H: 0 });
  changes.set(totalsRow, Object.fromEntries(Object.entries(totals).map(([column, number]) => [column, {
    formula: `SUM(${column}${firstConcert}:${column}${totalsRow - 1})`,
    cache: column === "F" ? number : number / 100,
  }])));

  function concertRow(row: string, number: number) {
    const concert = data.concerts[number - firstConcert];
    const ratio = { formula: `IFERROR(E${number}/F${number},"-")`,
      cache: concert ? concert.paidHonorariaMinor / concert.musicians / 100 : "-" };
    if (!concert) return editRow(row, { H: ratio }, formats.columns);
    return editRow(row, {
      A: Date.parse(concert.date + "T00:00:00Z") / 86_400_000 + 25569,
      B: concert.act + " – " + concert.venue,
      C: dkk(concert.ticketPriceMinor), D: dkk(concert.entranceIncomeMinor), E: dkk(concert.paidHonorariaMinor),
      F: concert.musicians, G: concert.usedClips, H: ratio,
    }, { ...formats.columns, A: dateStyle! });
  }

  const populated = new Set<number>();
  const updatedSheet = moveRows(sheet, insertion, appended).replace(rowPattern, (row: string, raw: string) => {
    const number = Number(raw);
    const sourceRow = insertion + appended;
    let prefix = "";
    if (number === sourceRow) {
      for (let index = insertion; index < sourceRow; index++)
        prefix += concertRow(moveRows(first, firstConcert, index - firstConcert), index);
    }
    if (number >= firstConcert && number < insertion) return concertRow(row, number);
    const values = changes.get(number);
    if (values) {
      populated.add(number);
      return prefix + editRow(row, values, number === totalsRow ? formats.totals : {});
    }
    // The final template has a shared formula on the instruction row as well.
    if (!half && number === sourceRow)
      return prefix + editRow(row, { H: { formula: `IFERROR(E${number}/F${number},"-")`, cache: "-" } });
    return prefix + row;
  });
  if (populated.size !== changes.size) throw Error("The Copenhagen template is missing an expected row.");
  return { xml: updatedSheet, styles: formats.xml, printRow: (half ? 27 : 86) + appended };
}

export async function makeCopenhagenWorkbook(data: ReturnType<typeof copenhagenWorkbookData>) {
  const files = unzipSync(await readFile(join(templateDirectory, sourceFiles[data.period])));
  const sheetPath = "xl/worksheets/sheet1.xml";
  const workbookPath = "xl/workbook.xml";
  const stylePath = "xl/styles.xml";
  const contents = workbookRows(data, strFromU8(files[sheetPath]), strFromU8(files[stylePath]));
  files[sheetPath] = strToU8(contents.xml);
  files[stylePath] = strToU8(contents.styles);
  files[workbookPath] = strToU8(strFromU8(files[workbookPath])
    .replace(/(!\$A\$1:)\$[GH]\$\d+(?=<\/definedName>)/, (_, start: string) => start + "$H$" + contents.printRow)
    .replace(/<calcPr\b/, '<calcPr fullCalcOnLoad="1"'));
  delete files["xl/calcChain.xml"];
  const rels = "xl/_rels/workbook.xml.rels";
  files[rels] = strToU8(strFromU8(files[rels]).replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/, ""));
  const types = "[Content_Types].xml";
  files[types] = strToU8(strFromU8(files[types]).replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/, ""));
  return zipSync(files, { level: 6 });
}

export function copenhagenWorkbookFilename(year: string, period: SettlementPeriod) {
  return `copenhagen-${period === "first-half" ? "half-year" : "final-settlement"}-${year}.xlsx`;
}
