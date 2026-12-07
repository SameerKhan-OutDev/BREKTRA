import { useEffect, useRef, useState, type FormEvent } from "react";
import { ExternalLink, Loader2, Plus, Search } from "lucide-react";
import { prospectCriteria, type ProspectSearchResult, type PublicProspect } from "../shared/prospect-search";
import { featureApi } from "./access";

const emptyCriteria = { role: "", sector: "", geography: "", companySize: "", buyingSignal: "", exclusions: "" };
const statusLabel = { match: "Evidence of a match", conflict: "Conflicting evidence", unknown: "Needs verification" };

export function PublicProspectSearch({ configured, disabled, stage }: {
  configured: boolean;
  disabled: boolean;
  stage: (candidate: PublicProspect, observedAt: string) => boolean;
}) {
  const [criteria, setCriteria] = useState(emptyCriteria);
  const [includeLinkedIn, setIncludeLinkedIn] = useState(true);
  const [includeThreads, setIncludeThreads] = useState(false);
  const [result, setResult] = useState<ProspectSearchResult>();
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [searching, setSearching] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setSearching(true);
    setError("");
    setNotice("");
    setResult(undefined);
    try {
      setResult(await featureApi<ProspectSearchResult>("/prospects/search", "POST", { ...criteria, includeLinkedIn, includeThreads }, request.signal));
      setFilter("all");
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : "Public web search failed.");
    } finally {
      pending.current = null;
      if (!request.signal.aborted) setSearching(false);
    }
  }

  const candidates = result?.candidates.filter(candidate => filter === "all" || candidate.fit === filter) || [];
  return <>
    {!configured && <p className="feature-help">Public web search is unavailable. Ask your administrator to check the Public Web Search setting and search provider on the host.</p>}
    <form className="feature-fields prospect-fields" onSubmit={search}>
      <div className="feature-row">
        {prospectCriteria.map(([key, label, limit]) => <label className="field" key={key}><span>{label}</span>
          <input required={key === "role"} value={criteria[key]} maxLength={limit} disabled={searching}
            placeholder={key === "buyingSignal" ? "e.g. seeking a Unity co-development partner" : undefined}
            onChange={event => setCriteria({ ...criteria, [key]: event.target.value })} />
        </label>)}
      </div>
      <label className="feature-check"><input type="checkbox" checked={includeLinkedIn} disabled={searching}
        onChange={event => setIncludeLinkedIn(event.target.checked)} /> Include public LinkedIn profile results</label>
      <label className="feature-check"><input type="checkbox" checked={includeThreads} disabled={searching}
        onChange={event => setIncludeThreads(event.target.checked)} /> Include public Threads results</label>
      <small>Ollama checks indexed excerpts locally. Enter a buying signal to look for a specific need, and open the sources to confirm it is still current.</small>
      <div className="feature-actions"><button className="button primary" disabled={!configured || searching || disabled || !criteria.role.trim()}>
        {searching ? <Loader2 size={16} className="spin" /> : <Search size={16} />} {searching ? "Searching and checking evidence…" : "Search public web"}
      </button></div>
    </form>
    {error && <p className="feature-error" role="alert">{error}</p>}
    {notice && <p className="note" role="status">{notice}</p>}
    {result && <section className="feature-fields" aria-label="Public search results">
      <p role="status">{result.candidates.length} candidates from {result.sources.length} indexed sources. Search observed {new Date(result.observedAt).toLocaleString()}.</p>
      {result.candidates.length > 0 && <label className="field"><span>Filter candidates</span>
        <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All candidates</option>
          {Object.entries(statusLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>}
      {candidates.map(candidate => <article className="evidence-card" key={`${candidate.name}:${candidate.company}`}>
        <h4>{candidate.name}</h4>
        <p>{[candidate.title, candidate.company, statusLabel[candidate.fit]].filter(Boolean).join(" · ")}</p>
        <ul>{candidate.checks.map(check => <li key={check.criterion}>
          {prospectCriteria.find(([key]) => key === check.criterion)?.[1]} · {statusLabel[check.status]}
          {check.quote && <> · <a href={check.url} target="_blank" rel="noreferrer">“{check.quote}”</a></>}
        </li>)}</ul>
        <details><summary>Indexed evidence</summary>
          {candidate.evidence.map(source => <p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">
            {source.title || source.url} <ExternalLink size={13} /></a><br />{source.excerpt}</p>)}
        </details>
        {candidate.email && <p>Indexed business email · {candidate.email}</p>}
        {candidate.profileUrl || candidate.email ? <button type="button" className="button" disabled={disabled || candidate.fit === "conflict"}
          onClick={() => setNotice(stage(candidate, result.observedAt) ? `${candidate.name} added to the review list.` : "This candidate is already staged or the review list is full.")}>
          <Plus size={15} /> Add to review list</button> : <small>A profile URL or sourced business email is required to stage this prospect.</small>}
      </article>)}
      {!candidates.length && <p>{result.candidates.length ? "No candidates match this view." : "No named candidates were supported by these excerpts. Try broader criteria or review the indexed sources."}</p>}
      {!!result.sources.length && <details><summary>All indexed sources</summary>
        {result.sources.map(source => <p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title || source.url}</a><br />{source.excerpt}</p>)}
      </details>}
    </section>}
  </>;
}
