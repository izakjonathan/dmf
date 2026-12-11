export function amountDkk(minorUnits: number) {
  return (minorUnits / 100).toFixed(2).replace(".", ",");
}

export function workbookReportCsv(rows: readonly (readonly string[])[]) {
  const cell = (value: string) => {
    const isNegativeNumber = /^-\d+(,\d+)?$/.test(value);
    const needsEscape = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value);
    const safe = needsEscape && !isNegativeNumber ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + rows.map(row => row.map(cell).join(";")).join("\r\n") + "\r\n";
}
