import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ExternalLink, ListChecks, Loader2, Search, Sparkles } from "lucide-react";
import type { DiscoveryBatch, DiscoveryCandidate, DiscoveryEntry, DiscoveryInput, DiscoveryList } from "../shared/discovery";
import { prospectCriteria } from "../shared/prospect-search";
import type { Workspace } from "../shared/types";
import { featureApi as api } from "./access";
import "./lead-discovery.css";

type ListSummary = DiscoveryList & { count: number };
type SavedList = { list: DiscoveryList; entries: DiscoveryEntry[] };
const blank = { role: "", sector: "", geography: "", companySize: "", buyingSignal: "", exclusions: "" };
const status = { match: "Matches filters", unknown: "Needs research", conflict: "Conflicts with filters" } as const;

function Evidence({ candidate }: { candidate: DiscoveryCandidate }) {
  return <details className="discovery-evidence">
    <summary>Evidence and fit checks</summary>
    <ul>
      {candidate.checks.map(check => <li key={check.criterion}>
        <strong>{prospectCriteria.find(([key]) => key === check.criterion)?.[1]}
          {check.status !== "unknown" && <small> · {check.status === "match" ? "Match" : "Conflict"}</small>}</strong>
        {check.quote ? <a href={check.url} target="_blank" rel="noreferrer">{check.quote} <ExternalLink size={12} /></a>
          : <span>Unknown</span>}
      </li>)}
    </ul>
    {candidate.evidence.map((source, index) => <section key={`${source.url}:${index}`}>
      <a href={source.url} target="_blank" rel="noreferrer">{source.title || new URL(source.url).hostname} <ExternalLink size={12} /></a>
      <p>{source.excerpt}</p>
    </section>)}
  </details>;
}

function Finding({ candidate, checked, disabled, change }: {
  candidate: DiscoveryCandidate; checked: boolean; disabled: boolean; change: () => void;
}) {
  return <article className="discovery-finding">
    <div className="discovery-finding-main">
      <label className="feature-check"><input type="checkbox" checked={checked} disabled={disabled} onChange={change} />
        <span><strong>{candidate.name}</strong><small>{[candidate.title, candidate.company].filter(Boolean).join(" · ") || "Role and company need evidence"}</small></span>
      </label>
      <span className={`badge ${candidate.fit === "match" ? "green" : candidate.fit === "conflict" ? "orange" : "neutral"}`}>{status[candidate.fit]}</span>
    </div>
    <p className="feature-help">{candidate.email || (candidate.profileUrl ? "LinkedIn profile found" : "Contact details unavailable")}</p>
    <Evidence candidate={candidate} />
  </article>;
}

export function LeadDiscovery({ workspace, refresh }: { workspace: Workspace; refresh: () => Promise<void> }) {
  const [view, setView] = useState<"search" | "lists">("search");
  const [criteria, setCriteria] = useState(blank);
  const [profile, setProfile] = useState("");
  const [urlText, setUrlText] = useState("");
  const [useIndex, setUseIndex] = useState(!!workspace.health.publicSearch);
  const [includeLinkedIn, setIncludeLinkedIn] = useState(false);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [destination, setDestination] = useState("");
  const [detail, setDetail] = useState<SavedList>();
  const [batch, setBatch] = useState<DiscoveryBatch>();
  const [chosen, setChosen] = useState<number[]>([]);
  const [selectedEntries, setSelectedEntries] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const searchRequest = useRef<AbortController | null>(null);
  const sheets = workspace.health.sheets.connected;
  const accounts = workspace.state.accounts.filter(item => item.status !== "demo" &&
    (!item.linkedin || item.linkedin.ownerId === (workspace.auth?.user?.id ?? "local-owner")));

  useEffect(() => {
    const initial = new AbortController();
    void api<ListSummary[]>("/discovery/lists", "GET", undefined, initial.signal).then(setLists)
      .catch(failure => { if (!initial.signal.aborted) setError(failure.message); });
    return () => { initial.abort(); searchRequest.current?.abort(); };
  }, []);

  async function perform(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    setNotice("");
    try { await fn(); }
    catch (failure) {
      if (!(failure instanceof Error && failure.name === "AbortError"))
        setError(failure instanceof Error ? failure.message : "Discovery could not complete this step.");
    } finally { setBusy(""); }
  }

  function loadList(id: string) {
    if (!id) { setDetail(undefined); return; }
    void perform("Opening list", async () => {
      setDetail(await api<SavedList>(`/discovery/lists/${id}`));
      setSelectedEntries([]);
    });
  }

  function useSavedSearch(list: DiscoveryList) {
    setCriteria(list.input.criteria);
    setUrlText(list.input.urls.join("\n"));
    setUseIndex(list.input.useIndex && !!workspace.health.publicSearch);
    setIncludeLinkedIn(list.input.includeLinkedIn);
    setDestination(list.id);
    setProfile("");
    setBatch(undefined);
    setNotice("");
    setView("search");
  }

  function search() {
    const input: DiscoveryInput = { criteria, urls: urlText.split(/\s+/).filter(Boolean), useIndex, includeLinkedIn: useIndex && includeLinkedIn };
    const abort = new AbortController();
    searchRequest.current = abort;
    setBatch(undefined);
    setChosen([]);
    void perform("Finding leads", async () => {
      try {
        const result = await api<DiscoveryBatch>("/discovery/search", "POST", input, abort.signal);
        setBatch(result);
        setChosen(result.candidates.flatMap((candidate, index) => candidate.fit === "match" ? [index] : []));
      } finally { searchRequest.current = null; }
    });
  }

  function save() {
    void perform("Saving list", async () => {
      const existing = lists.find(list => list.id === destination);
      const result = await api<{ list: DiscoveryList; added: number; enriched: number; skipped: number }>("/discovery/lists", "POST", {
        batchId: batch?.id, listId: existing?.id, name: existing?.name ?? name, selected: chosen,
      });
      setLists(await api<ListSummary[]>("/discovery/lists"));
      setDetail(await api<SavedList>(`/discovery/lists/${result.list.id}`));
      setSelectedEntries([]);
      setView("lists");
      setNotice(`${result.added} saved · ${result.enriched} enriched · ${result.skipped} skipped.`);
    });
  }

  function assign() {
    void perform("Adding leads", async () => {
      const result = await api<{ imported: number; skipped: number }>(`/discovery/lists/${detail?.list.id}/assign`, "POST",
        { accountId: account, selected: selectedEntries });
      await refresh();
      setSelectedEntries([]);
      setNotice(`${result.imported} added to Leads for outreach review · ${result.skipped} skipped.`);
    });
  }

  return <div className="form-body lead-discovery">
    <div className="feature-source-switch" role="group" aria-label="Discovery views">
      <button type="button" aria-pressed={view === "search"} disabled={!!busy} onClick={() => setView("search")}><Search size={16} /> Search</button>
      <button type="button" aria-pressed={view === "lists"} disabled={!!busy} onClick={() => setView("lists")}><ListChecks size={16} /> Saved lists</button>
    </div>
    {error && <p className="feature-error" role="alert">{error}</p>}
    {notice && <p className="note" role="status">{notice}</p>}
    {busy && <div className="discovery-progress" role="status"><Loader2 size={16} className="spin" /> {busy}…
      {searchRequest.current && <button className="text-button" onClick={() => searchRequest.current?.abort()}>Cancel search</button>}
    </div>}
    {view === "search" ? <>
      <form className="discovery-form feature-reveal" onSubmit={event => { event.preventDefault(); search(); }}>
        <fieldset disabled={!!busy}>
          {!!workspace.state.icpProfiles.length && <label className="field">
            <span>Ideal customer profile</span>
            <select value={profile} onChange={event => {
              const profileId = event.target.value;
              setProfile(profileId);
              if (profileId) void perform("Reading customer profile", async () => {
                setCriteria(await api<typeof blank>("/discovery/criteria", "POST", { profileId }));
              });
            }}>
              <option value="">Enter filters directly</option>
              {workspace.state.icpProfiles.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
            </select>
          </label>}
          <div className="discovery-filters">
            {prospectCriteria.map(([key, label, max]) => <label className="field" key={key}><span>{label}</span>
              <input required={key === "role"} maxLength={max} value={criteria[key]}
                onChange={event => setCriteria(current => ({ ...current, [key]: event.target.value }))}
                placeholder={key === "role" ? "e.g. Director of Operations" : undefined} />
            </label>)}
          </div>
          <label className="feature-check"><input type="checkbox" checked={useIndex} disabled={!workspace.health.publicSearch}
            onChange={event => setUseIndex(event.target.checked)} /> Search the public web index</label>
          {useIndex && <label className="feature-check"><input type="checkbox" checked={includeLinkedIn}
            onChange={event => setIncludeLinkedIn(event.target.checked)} /> Include LinkedIn profiles from the public index</label>}
          <label className="field"><span>Public company or directory pages</span>
            <textarea rows={3} maxLength={2700} required={!useIndex} value={urlText} onChange={event => setUrlText(event.target.value)}
              placeholder="https://company.example/team" />
            <small>Up to six HTTPS URLs, one per line. {workspace.health.publicSearch ? "Add pages to supplement the index results." : "Use URLs now or enable Public Web Search in Settings."}</small>
          </label>
          <button className="button primary"><Sparkles size={16} /> Find leads</button>
        </fieldset>
      </form>
      {batch && <section className="discovery-results feature-reveal" aria-label="Discovery results">
        <h3>{batch.candidates.length} findings from {batch.sourcesRead} public sources</h3>
        {!!batch.issues.length && <details className="discovery-evidence">
          <summary>{batch.issues.length} source {batch.issues.length === 1 ? "issue" : "issues"}</summary>
          {batch.issues.map(item => <p key={item.url}>{item.url || "Public web index"} · {item.message}</p>)}
        </details>}
        {!batch.candidates.length && <p className="feature-help">Try a narrower role or add a page with a current team or leadership listing.</p>}
        {batch.candidates.map((candidate, index) => <Finding key={index} candidate={candidate} checked={chosen.includes(index)}
          disabled={!!busy || candidate.fit === "conflict"} change={() => setChosen(items => items.includes(index) ? items.filter(item => item !== index) : [...items, index])} />)}
        {!!batch.candidates.length && <form className="discovery-form" onSubmit={event => { event.preventDefault(); save(); }}>
          <fieldset disabled={!!busy || !sheets}>
            {!!lists.length && <label className="field"><span>Destination</span><select value={destination} onChange={event => setDestination(event.target.value)}>
              <option value="">New list</option>{lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
            </select></label>}
            {!destination && <label className="field"><span>List name</span>
              <input required minLength={2} maxLength={100} value={name} onChange={event => setName(event.target.value)} />
            </label>}
            <button className="button primary" disabled={!chosen.length}><Check size={16} /> Save {chosen.length} selected</button>
          </fieldset>
          {!sheets && <p className="feature-help">Connect Google Sheets to save discovery lists.</p>}
        </form>}
      </section>}
    </> : <section className="discovery-results feature-reveal" aria-label="Saved discovery lists">
      <label className="field"><span>Discovery list</span>
        <select value={detail?.list.id ?? ""} disabled={!!busy} onChange={event => loadList(event.target.value)}>
          <option value="">Choose a list</option>
          {lists.map(list => <option key={list.id} value={list.id}>{list.name} · {list.count}</option>)}
        </select>
      </label>
      {!lists.length && <p className="feature-help">Run a search and save selected findings to build your first list.</p>}
      {detail && <>
        <button className="button" disabled={!!busy} onClick={() => useSavedSearch(detail.list)}><Search size={15} /> Load saved search</button>
        <p className="feature-help">Select results with a business email or LinkedIn profile to add to Leads under an outreach account.</p>
        {detail.entries.map(entry => <Finding key={entry.id} candidate={entry} checked={selectedEntries.includes(entry.id)}
          disabled={!!busy || entry.fit === "conflict" || !(entry.email || entry.profileUrl) ||
            (!selectedEntries.includes(entry.id) && selectedEntries.length >= 25)}
          change={() => setSelectedEntries(items => items.includes(entry.id) ? items.filter(item => item !== entry.id) : [...items, entry.id])} />)}
        <form className="discovery-form" onSubmit={event => { event.preventDefault(); assign(); }}>
          <fieldset disabled={!!busy || !sheets}>
            <label className="field"><span>Outreach account</span>
              <select required value={account} onChange={event => setAccount(event.target.value)}>
                <option value="">Choose an account</option>{accounts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <button className="button primary" disabled={!selectedEntries.length || !accounts.length}>
              Add {selectedEntries.length} to Leads <ArrowRight size={16} />
            </button>
          </fieldset>
        </form>
      </>}
    </section>}
  </div>;
}
