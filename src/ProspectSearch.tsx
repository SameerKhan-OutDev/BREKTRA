import { useState, type FormEvent } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import type { Workspace } from "../shared/types";
import type { PublicProspect } from "../shared/prospect-search";
import { featureApi as api, type Action } from "./access";
import { PublicProspectSearch } from "./PublicProspectSearch";
import { CsvProspectImport } from "./CsvProspectImport";

const emptyProspect = { name: "", profileUrl: "", title: "", company: "", notes: "" };
type StagedProspect = typeof emptyProspect & { email?: string };

export function ProspectSearch({ workspace, action, busy, close, publicOnly = false }: {
  workspace: Workspace;
  action: Action;
  busy: boolean;
  close: () => void;
  publicOnly?: boolean;
}) {
  const { state, health, auth } = workspace;
  const campaigns = state.campaigns.filter((campaign) => {
    const account = state.accounts.find((item) => item.id === campaign.accountId);
    return account && (!account.linkedin || account.linkedin.ownerId === (auth?.user?.id || "local-owner"));
  });
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || "");
  const [keywords, setKeywords] = useState(campaigns[0]?.icp.slice(0, 300) || "");
  const [draft, setDraft] = useState(emptyProspect);
  const [mode, setMode] = useState<"public" | "manual" | "csv">("public");
  const [prospects, setProspects] = useState<StagedProspect[]>([]);
  const [notice, setNotice] = useState("");
  const [profileError, setProfileError] = useState("");
  const campaign = campaigns.find((item) => item.id === campaignId);
  const canImport = health.sheets.connected && campaign && state.accounts.some(
    (account) => account.id === campaign.accountId && account.status !== "demo",
  );
  const search = new URL("https://www.linkedin.com/search/results/people/");
  search.searchParams.set("keywords", keywords.trim());

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || prospects.length >= 25 || busy) return;
    if (!/^https?:\/\/(www\.)?linkedin\.com\/in\/[^/?#]+\/?([?#].*)?$/i.test(draft.profileUrl.trim())) {
      setProfileError("Use a full linkedin.com/in/ profile URL.");
      return;
    }
    setProspects([...prospects, { ...draft, name, profileUrl: draft.profileUrl.trim() }]);
    setDraft(emptyProspect);
    setNotice("");
  }

  async function save() {
    if (!canImport || !prospects.length || busy) return;
    await action(async () => {
      const route = mode === "public" ? "/prospects/import" : "/linkedin/prospects/import";
      const result = await api<{ imported: number; skipped: number }>(route, "POST", { campaignId, prospects });
      setProspects([]);
      setNotice(`${result.imported} added for review. ${result.skipped} skipped because they already exist or opted out.`);
    });
  }

  function stage(candidate: PublicProspect, observedAt: string) {
    if (prospects.length >= 25 || prospects.some(item => (candidate.profileUrl && item.profileUrl === candidate.profileUrl) ||
      (candidate.email && item.email === candidate.email))) return false;
    const { name, title, company, profileUrl, email, evidence } = candidate;
    const signal = candidate.checks.find(check => check.criterion === "buyingSignal" && check.status === "match");
    const notes = [`Public web candidate · ${observedAt.slice(0, 10)}`,
      ...(signal ? [signal.url, `Buying signal excerpt · ${signal.quote}`] : []),
      ...evidence.filter(source => source.url !== signal?.url).map(source => source.url)]
      .reduce((text, line) => text.length + line.length < 500 ? `${text}${text ? "\n" : ""}${line}` : text, "");
    setProspects([...prospects, { name, title, company, profileUrl, email, notes }]);
    setNotice("");
    return true;
  }

  return <>
    <div className="form-body prospect-intake-controls">
      <label className="field"><span>Campaign</span>
        <select value={campaignId} disabled={busy || prospects.length > 0} onChange={(event) => {
          const selected = campaigns.find((item) => item.id === event.target.value);
          setCampaignId(event.target.value);
          setKeywords(selected?.icp.slice(0, 300) || "");
          setNotice("");
        }}>
          {campaigns.length === 0 && <option value="">No campaigns available</option>}
          {campaigns.map((item) => <option key={item.id} value={item.id}>{item.name}{item.browserOnly ? " · Browser profile" : ""}</option>)}
        </select>
        <small>Uses the campaign’s audience and account. Imports go into a separate lead source for review.</small>
      </label>
      {!publicOnly && <label className="field"><span>Intake method</span>
        <select value={mode} disabled={busy || prospects.length > 0} onChange={event => {
          const method = event.target.value;
          setMode(method === "csv" || method === "manual" ? method : "public");
          setNotice("");
        }}>
          <option value="public">Public web search</option>
          <option value="manual">Manual LinkedIn research</option>
          <option value="csv">Import CSV</option>
        </select>
      </label>}
    </div>
    {mode === "csv" ? <CsvProspectImport key={campaignId} campaignId={campaignId} canImport={!!canImport} action={action} busy={busy} close={close} /> : <>
    <div className="form-body">
      {mode === "public" ? <PublicProspectSearch configured={!!health.publicSearch} disabled={busy} stage={stage} /> : <>
      <label className="field"><span>Search keywords</span>
        <textarea rows={2} maxLength={300} value={keywords} onChange={(event) => setKeywords(event.target.value)}
          placeholder="e.g. logistics director, distribution, Karachi" />
        <small>Keep job titles and industry terms here. Refine geography, company and seniority in LinkedIn.</small>
      </label>
      <div className="feature-actions">
        {keywords.trim() && <a className="button" href={search.href} target="_blank" rel="noreferrer">Search LinkedIn <ExternalLink size={14}/></a>}
        <a className="button" href="https://www.linkedin.com/sales/search/people" target="_blank" rel="noreferrer">Open Sales Navigator <ExternalLink size={14}/></a>
      </div>
      <form className="feature-fields prospect-fields" onSubmit={add}>
        <label className="field"><span>Prospect name</span>
          <input required maxLength={100} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </label>
        <label className="field"><span>LinkedIn profile URL</span>
          <input required type="url" maxLength={500} aria-invalid={!!profileError}
            placeholder="https://www.linkedin.com/in/…" value={draft.profileUrl} onChange={(event) => {
              setDraft({ ...draft, profileUrl: event.target.value });
              setProfileError("");
            }} />
        </label>
        {profileError && <p className="feature-error" role="alert">{profileError}</p>}
        <div className="form-row">
          <label className="field"><span>Job title (optional)</span>
            <input maxLength={150} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          </label>
          <label className="field"><span>Company (optional)</span>
            <input maxLength={150} value={draft.company} onChange={(event) => setDraft({ ...draft, company: event.target.value })} />
          </label>
        </div>
        <label className="field"><span>Why they match (optional)</span>
          <textarea rows={2} maxLength={500} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
        </label>
        <div className="feature-actions"><button className="button" disabled={busy || prospects.length >= 25}><Plus size={15}/> Add to import list</button></div>
      </form>
      </>}
      {prospects.map((prospect, index) => <div className="linkedin-account" key={index}>
        <div><strong>{prospect.name}</strong><p>{[prospect.title, prospect.company, prospect.email, prospect.profileUrl, prospect.notes].filter(Boolean).join(" · ")}</p></div>
        <button className="icon-button" aria-label={`Remove ${prospect.name}`} disabled={busy}
          onClick={() => setProspects(prospects.filter((_, itemIndex) => itemIndex !== index))}><X size={16}/></button>
      </div>)}
      {!canImport && <p className="feature-help">To import, connect Google Sheets and choose a campaign with a real account.</p>}
      {notice && <p className="note" role="status">{notice}</p>}
    </div>
    <div className="modal-footer">
      <button className="button" onClick={close} disabled={busy}>{publicOnly ? "Back to AI Agent" : "Close"}</button>
      <button className="button primary" disabled={!canImport || busy || !prospects.length} onClick={() => void save()}>
        Import {prospects.length || ""} {prospects.length === 1 ? "prospect" : "prospects"}
      </button>
    </div>
    </>}
  </>;
}
