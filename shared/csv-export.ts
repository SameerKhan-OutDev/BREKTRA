export function spreadsheetCsv(rows: readonly (readonly string[])[]) {
  const cell = (value: string) => {
    // Spreadsheet apps can interpret imported CSV cells as formulas, even when quoted.
    const safe = /^[\t\r\n]|^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
