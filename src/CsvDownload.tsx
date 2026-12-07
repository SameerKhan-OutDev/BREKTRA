import { Download } from "lucide-react";
import { spreadsheetCsv } from "../shared/csv-export";

export function CsvDownload({ label, name, rows, count }: {
  label: string;
  name: string;
  rows: () => string[][];
  count: number;
}) {
  function download() {
    const file = new Blob([spreadsheetCsv(rows())], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `brektra-${name}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <button className="button" disabled={!count} onClick={download}>
    <Download size={16} /> {label} ({count})
  </button>;
}
