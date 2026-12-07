import { useRef, useState, type ChangeEvent } from "react";
import { csvFields, csvMaxBytes, csvMaxRows, parseProspectCsv, type CsvField, type CsvIntakePreview, type CsvMapping } from "../shared/csv-intake";
import { featureApi as api, type Action } from "./access";

const labels: Record<CsvField, string> = {
  name: "Name", profileUrl: "LinkedIn profile URL", email: "Business email",
  title: "Job title", company: "Company", notes: "Source evidence or notes",
};
const headerNames: Record<CsvField, string[]> = {
  name: ["name", "fullname", "prospectname"],
  profileUrl: ["profileurl", "linkedin", "linkedinurl", "linkedinprofileurl"],
  email: ["email", "businessemail", "workemail"],
  title: ["title", "jobtitle"], company: ["company", "companyname"], notes: ["notes", "evidence", "sourceevidence"],
};
type ImportResult = { imported: number; duplicate: number; excluded: number; conflict: number; invalid: number };

export function CsvProspectImport({ campaignId, canImport, action, busy, close }: {
  campaignId: string;
  canImport: boolean;
  action: Action;
  busy: boolean;
  close: () => void;
}) {
  const [file, setFile] = useState<{ filename: string; csv: string; header: string[] }>();
  const [mapping, setMapping] = useState<CsvMapping>({});
  const [preview, setPreview] = useState<CsvIntakePreview>();
  const [selected, setSelected] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImportResult>();
  const [reading, setReading] = useState(false);
  const currentFile = useRef(0);
  const locked = busy || reading;

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    if (!next) return;
    event.target.value = "";
    const readId = ++currentFile.current;
    setFile(undefined);
    setPreview(undefined);
    setResult(undefined);
    setError("");
    setReading(true);
    try {
      if (next.size > csvMaxBytes) throw new Error("Use a CSV file up to 32 KB.");
      const csv = new TextDecoder("utf-8", { fatal: true }).decode(await next.arrayBuffer());
      const { header } = parseProspectCsv(csv);
      if (currentFile.current !== readId) return;
      setFile({ filename: next.name, csv, header });
      const initial: CsvMapping = {};
      for (const field of csvFields) {
        const index = header.findIndex(name => headerNames[field].includes(name.toLowerCase().replace(/[^a-z]/g, "")));
        if (index >= 0) initial[field] = index;
      }
      setMapping(initial);
    } catch (err) {
      if (currentFile.current === readId) setError(err instanceof TypeError ? "Save the CSV as UTF-8 and choose it again." : (err as Error).message);
    } finally {
      if (currentFile.current === readId) setReading(false);
    }
  }

  const columns = Object.values(mapping).filter(value => value !== undefined);
  const mapped = mapping.name !== undefined && (mapping.profileUrl !== undefined || mapping.email !== undefined)
    && new Set(columns).size === columns.length;
  const payload = file && { campaignId, filename: file.filename, csv: file.csv, mapping };

  async function review() {
    if (!payload || !mapped || !canImport || locked) return;
    setPreview(undefined);
    setResult(undefined);
    await action(async () => {
      const data = await api<CsvIntakePreview>("/prospects/csv", "POST", payload);
      setPreview(data);
      setSelected(data.rows.filter(row => row.status === "ready").map(row => row.row));
    });
  }

  async function save() {
    if (!payload || !preview || !selected.length || !canImport || locked) return;
    await action(async () => {
      const summary = await api<ImportResult>("/prospects/csv", "POST", { ...payload, selected, accountId: preview.accountId });
      setResult(summary);
      setPreview(undefined);
      setSelected([]);
    });
  }

  return <>
    <div className="form-body">
      <label className="field"><span>Choose a CSV file</span>
        <input type="file" accept=".csv,text/csv" disabled={locked} onChange={event => void open(event)} />
        <small>Use a comma-separated UTF-8 file with headers, up to {csvMaxRows} prospects and 32 KB.</small>
      </label>
      {error && <p className="feature-error" role="alert">{error}</p>}
      {file && <>
        <p className="feature-help">{file.filename}</p>
        <div className="feature-fields prospect-fields">
          {csvFields.map(field => <label className="field" key={field}><span>{labels[field]}</span>
            <select value={mapping[field] ?? ""} disabled={locked} onChange={event => {
              setMapping({ ...mapping, [field]: event.target.value === "" ? undefined : Number(event.target.value) });
              setPreview(undefined);
              setResult(undefined);
            }}>
              <option value="">Unmapped</option>
              {file.header.map((name, index) => <option key={index} value={index}>{index + 1}. {name}</option>)}
            </select>
          </label>)}
        </div>
        <p className="feature-help">Map distinct columns for name and at least one contact identity. Use email addresses you obtained for the individual.</p>
        <div className="feature-actions">
          <button type="button" className="button" disabled={locked || !canImport || !mapped} onClick={() => void review()}>Preview records</button>
        </div>
      </>}
      {!canImport && <p className="feature-help">To preview and import, connect Google Sheets and choose a campaign with a real account.</p>}
      {preview && <>
        <p className="note" role="status">{preview.campaign} · {preview.accountName} · {preview.source} in the BREKTRA control spreadsheet. {selected.length} selected.</p>
        <div className="csv-preview">
          {preview.rows.map(row => <div className="linkedin-account" key={row.row}>
            <div>
              <strong>Record {row.row} · {row.fields.name || "Unnamed prospect"}</strong>
              <p>{[row.fields.title, row.fields.company, row.fields.profileUrl, row.fields.email, row.fields.notes].filter(Boolean).join(" · ")}</p>
              <p className="feature-help">{row.status === "ready" ? "Ready for import" : `${row.status[0].toUpperCase()}${row.status.slice(1)} · ${row.detail}`}</p>
            </div>
            {row.status === "ready" && <input type="checkbox" checked={selected.includes(row.row)} disabled={locked}
              aria-label={`Include record ${row.row}, ${row.fields.name}`} onChange={event =>
                setSelected(event.target.checked ? [...selected, row.row] : selected.filter(value => value !== row.row))} />}
          </div>)}
        </div>
      </>}
      {result && <p className="note" role="status">{result.imported} added for outreach review · {result.duplicate} duplicates · {result.excluded} excluded · {result.conflict} conflicts · {result.invalid} invalid among selected records.</p>}
    </div>
    <div className="modal-footer">
      <button type="button" className="button" onClick={close} disabled={busy}>Close</button>
      <button type="button" className="button primary" disabled={locked || !canImport || !preview || !selected.length} onClick={() => void save()}>
        Import selected{selected.length ? ` (${selected.length})` : ""}
      </button>
    </div>
  </>;
}
