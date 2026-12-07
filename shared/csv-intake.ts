export const csvFields = ["name", "profileUrl", "email", "title", "company", "notes"] as const;
export type CsvField = (typeof csvFields)[number];
export type CsvMapping = Partial<Record<CsvField, number>>;
export const csvMaxRows = 25;
export const csvMaxBytes = 32_768;

export interface CsvIntakeRow {
  row: number;
  fields: Record<CsvField, string>;
  status: "ready" | "duplicate" | "excluded" | "conflict" | "invalid";
  detail: string;
}

export interface CsvIntakePreview {
  rows: CsvIntakeRow[];
  source: string;
  campaign: string;
  accountId: string;
  accountName: string;
  observedAt: string;
}

export function parseProspectCsv(input: string) {
  if (new TextEncoder().encode(input).length > csvMaxBytes) throw new Error("Use a CSV file up to 32 KB.");
  const csv = input.replace(/^\uFEFF/, "");
  // Each token consumes one field and its following delimiter.
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\r|\n|$)/y;
  const records: { row: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let row = 1;
  while (field.lastIndex < csv.length) {
    const match = field.exec(csv);
    if (!match) throw new Error(`Invalid CSV quoting in record ${row}.`);
    cells.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    if (match[3] === "," && field.lastIndex < csv.length) continue;
    if (match[3] === ",") cells.push("");
    if (cells.some(Boolean)) records.push({ row, cells });
    if (records.length > csvMaxRows + 1) throw new Error(`Use up to ${csvMaxRows} prospect records per file.`);
    cells = [];
    row++;
  }
  const header = records.shift()?.cells;
  if (!header || header.length < 2 || header.some(cell => !cell)) throw new Error("Use a CSV header with at least two named columns.");
  if (!records.length) throw new Error("The CSV has no prospect records.");
  return { header, records };
}
