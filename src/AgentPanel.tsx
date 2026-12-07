import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowUpRight, Check, FlaskConical, Search, Sparkles, X } from "lucide-react";
import type { AgentBrief, AgentProposal, AgentRun } from "../shared/agent";
import type { Workspace } from "../shared/types";
import { featureApi as api } from "./access";
import { AgentButton } from "./AgentButton";
import { ProspectSearch } from "./ProspectSearch";

type Proposal = { rows: AgentProposal[]; version: string; viewedAt: string; seal: string };
const newDraft = { mailbox: "", recipient: "", subject: "", body: "" };
const labels: Record<AgentRun["status"], string> = {
  queued: "Queued", running: "Researching", ready: "Ready for review", paused: "Paused", cancelled: "Cancelled",
};
const route = "/agent/runs";
function operationId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function NeonButton({ children, action, disabled, submit = false }: {
  children: ReactNode; action?: () => void; disabled?: boolean; submit?: boolean;
}) {
  return <AgentButton type={submit ? "submit" : "button"} onClick={action} disabled={disabled}>{children}</AgentButton>;
}

export default function AgentPanel({ open, close, workspace, refreshWorkspace }: {
  open: boolean; close: () => void; workspace: Workspace; refreshWorkspace: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const campaigns = workspace.state.campaigns.filter(c => {
    const linkedIn = workspace.state.accounts.find(a => a.id === c.accountId)?.linkedin;
    return !c.browserOnly && (!linkedIn || linkedIn.ownerId === workspace.auth?.user?.id);
  });
  const [brief, setBrief] = useState<Omit<AgentBrief, "sources">>({
    campaignId: campaigns[0]?.id || "", sectors: "", geography: "", companySize: "", exclusions: "",
  });
  const [sources, setSources] = useState("");
  const [findingProspects, setFindingProspects] = useState(false);
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [selected, setSelected] = useState("");
  const [proposal, setProposal] = useState<Proposal>();
  const [selectedRows, setSelectedRows] = useState<number[]>([]);
  const [draft, setDraft] = useState(newDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [gmail, setGmail] = useState<{ email: string; connected: boolean; redirectUri: string }>();
  const pendingRun = useRef<{ scope: string; id: string } | undefined>(undefined);
  const pendingCommit = useRef<{ scope: string; id: string } | undefined>(undefined);
  const requestSequence = useRef(0);
  const run = runs.find(item => item.id === selected);
  const campaign = campaigns.find(item => item.id === brief.campaignId);
  const updateRun = (item: AgentRun) => {
    requestSequence.current++;
    setRuns(list => [item, ...list.filter(r => r.id !== item.id)]);
  };
  const resetReview = () => { setProposal(undefined); setSelectedRows([]); setDraft(newDraft); setNotice(""); };
  const pick = (id: string) => { setSelected(id); resetReview(); setError(""); };

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);
  const approvedMailbox = run?.draft?.mailbox;
  const gmailEnabled = workspace.health.agent?.gmail;
  useEffect(() => {
    if (!open || !gmailEnabled || !approvedMailbox) return;
    let current = true;
    void api<{ connected: boolean; redirectUri: string }>(`/agent/gmail/status?email=${encodeURIComponent(approvedMailbox)}`)
      .then(data => { if (current) setGmail({ email: approvedMailbox, ...data }); })
      .catch(() => { if (current) setGmail(undefined); });
    return () => { current = false; };
  }, [open, gmailEnabled, approvedMailbox]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    let loading = false;
    const poll = async () => {
      if (loading) return;
      loading = true;
      const version = requestSequence.current;
      try {
        const list = await api<AgentRun[]>(route);
        if (alive && version === requestSequence.current) setRuns(list);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Unable to load research history.");
      } finally { loading = false; }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [open]);

  const perform = async (operation: () => Promise<void>) => {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "The agent could not complete that action."); return false; }
    finally { setBusy(false); }
  };
  const start = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const scope = { ...brief, sources: sources.split(/\r?\n/).map(s => s.trim()).filter(Boolean) };
    void perform(async () => {
      if (pendingRun.current?.scope !== JSON.stringify(scope))
        pendingRun.current = { scope: JSON.stringify(scope), id: operationId() };
      const result = await api<AgentRun>(route, "POST", { id: pendingRun.current.id, brief: scope });
      pendingRun.current = undefined;
      updateRun(result);
      pick(result.id);
    });
  };
  const runAction = (action: "cancel" | "resume") => {
    if (run) void perform(async () => updateRun(await api<AgentRun>(`${route}/${run.id}/${action}`, "POST")));
  };
  const review = () => {
    if (run) void perform(async () => {
      setProposal(await api<Proposal>(`${route}/${run.id}/proposal`));
      setSelectedRows([]);
    });
  };
  const commit = () => {
    if (!run || !proposal) return;
    void perform(async () => {
      const { rows: _, ...approval } = proposal;
      const scope = JSON.stringify([run.id, proposal.version, [...selectedRows].sort()]);
      if (pendingCommit.current?.scope !== scope) pendingCommit.current = { scope, id: operationId() };
      updateRun(await api<AgentRun>(`${route}/${run.id}/crm`, "POST", {
        ...approval, rows: selectedRows, operationId: pendingCommit.current.id,
      }));
      pendingCommit.current = undefined;
      setProposal(undefined);
      setNotice("CRM records saved. Approve the new leads separately in Leads before preparing outreach.");
      void refreshWorkspace().catch(() => {});
    });
  };
  const prepareDraft = (recipient: string, title: string) => {
    if (!run) return;
    setDraft({
      recipient, mailbox: workspace.state.mailboxes.find(m => m.provider === "gmail" || workspace.health.mode === "demo")?.email || "",
      subject: `A question for ${title || "your team"}`.slice(0, 150),
      body: `Hello,\n\n${run.service || "I’d like to introduce our services."}\n\nWould you be open to a short conversation about whether this fits your team?\n\nBest regards`,
    });
  };
  const approveDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (run) void perform(async () => {
      updateRun(await api<AgentRun>(`${route}/${run.id}/draft`, "POST", { ...draft, operationId: operationId() }));
      setDraft(newDraft);
      setNotice("The exact draft is approved and available to copy.");
    });
  };
  const connectGmail = () => {
    if (approvedMailbox) void perform(async () => {
      const connection = await api<{ url: string }>("/agent/gmail/connect", "POST", { email: approvedMailbox });
      window.location.assign(connection.url);
    });
  };
  const gmailAction = (action: "gmail" | "reconcile") => {
    if (run?.draft) void perform(async () => {
      updateRun(await api<AgentRun>(`${route}/${run.id}/${action}`, "POST", { operationId: run.draft?.operationId }));
    });
  };
  const search = new URL("https://www.linkedin.com/search/results/people/");
  search.searchParams.set("keywords", (run?.brief.sectors || campaign?.icp || "").slice(0, 300));
  const canCopy = !!run?.draft && Date.parse(run.draft.expiresAt) > Date.now();

  return <dialog ref={dialog} className="agent-panel" aria-labelledby="agent-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="agent-header">
      <span className="agent-mark"><Sparkles size={22} /></span>
      <div><p className="agent-kicker">BREKTRA 1.0 · WORKSPACE PREVIEW</p><h2 id="agent-title">AI Agent</h2></div>
      <NeonButton action={close}><X size={17} /> Close</NeonButton>
    </header>
    <div className="agent-scroll">
      {findingProspects ? <section className="agent-card">
        <h3>Public web prospect search</h3>
        {error && <p className="agent-error" role="alert">{error}</p>}
        <ProspectSearch workspace={workspace} publicOnly busy={busy} close={() => setFindingProspects(false)}
          action={operation => perform(async () => { await operation(); await refreshWorkspace(); })} />
      </section> : <>
      <p className="agent-intro">Research approved sources with Ollama, review evidence, and decide what moves into your CRM and email drafts.</p>
      <div className="agent-actions">
        <NeonButton action={() => { setError(""); setFindingProspects(true); }} disabled={busy}><Search size={16} /> Find prospects on the public web</NeonButton>
      </div>
      <div className="agent-mode"><FlaskConical size={16} />{workspace.health.mode === "demo" ? "Demo run history resets on restart" : "Run history is saved in this workspace"}
        <span>{workspace.health.ollama.model}</span></div>
      {error && <p className="agent-error" role="alert">{error}</p>}
      {notice && <p className="agent-notice" role="status">{notice}</p>}
      <div className="agent-history">
        <label>Research history<select value={selected} onChange={e => pick(e.target.value)} disabled={busy}>
          <option value="">New research brief</option>
          {runs.map(item => <option value={item.id} key={item.id}>{item.campaignName} · {labels[item.status]} · {new Date(item.createdAt).toLocaleString()}</option>)}
        </select></label>
      </div>
      {!run ? <form className="agent-card agent-appear" onSubmit={start}>
        <h3>Approval A · Research scope</h3>
        <label>Campaign<select required value={brief.campaignId} onChange={e => setBrief({ ...brief, campaignId: e.target.value })}>
          <option value="">Choose a campaign</option>
          {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
        {campaign && <p className="agent-context">Service context · {campaign.selling || "No service description saved."}</p>}
        <div className="agent-grid">
          <label>Target sectors<input required maxLength={300} value={brief.sectors} onChange={e => setBrief({ ...brief, sectors: e.target.value })} /></label>
          <label>Geography<input required maxLength={200} value={brief.geography} onChange={e => setBrief({ ...brief, geography: e.target.value })} /></label>
          <label>Company size<input maxLength={100} value={brief.companySize} onChange={e => setBrief({ ...brief, companySize: e.target.value })} /></label>
          <label>Exclusions<input maxLength={300} value={brief.exclusions} onChange={e => setBrief({ ...brief, exclusions: e.target.value })} /></label>
        </div>
        <label>Permitted public company pages<textarea required rows={2} value={sources} maxLength={1001}
          onChange={e => setSources(e.target.value)} placeholder="One HTTPS URL per line" /></label>
        <p>Up to two pages and two prospects per run. Local Ollama only. Research has a two-minute time limit.</p>
        <NeonButton submit disabled={busy || !campaign}><Sparkles size={16} /> Approve scope and start</NeonButton>
      </form> : <>
        <section className="agent-card agent-appear" key={run.id}>
          <div className="agent-row"><h3>{run.campaignName}</h3><span className="agent-status">{labels[run.status]}</span></div>
          <p role="status">{run.detail}</p>
          <progress max={run.brief.sources.length} value={run.evidence.length} aria-label="Research progress" />
          <details><summary>Approved research scope</summary>
            <p>{[run.brief.sectors, run.brief.geography, run.brief.companySize].filter(Boolean).join(" · ")}</p>
            {run.brief.exclusions && <p>Exclusions · {run.brief.exclusions}</p>}
            <ul>{run.brief.sources.map(url => <li key={url}>{url}</li>)}</ul>
          </details>
          <div className="agent-actions">
            {["queued", "running", "paused"].includes(run.status) && <NeonButton action={() => runAction("cancel")} disabled={busy}>Cancel run</NeonButton>}
            {run.status === "paused" && <NeonButton action={() => runAction("resume")} disabled={busy}>Reapprove scope and resume</NeonButton>}
            {["ready", "cancelled", "paused"].includes(run.status) && !run.crm && !run.draft?.gmailStatus && <NeonButton disabled={busy} action={() => {
              void perform(async () => {
                await api(`${route}/${run.id}`, "DELETE");
                requestSequence.current++;
                setRuns(list => list.filter(item => item.id !== run.id));
                pick("");
              });
            }}>Delete run</NeonButton>}
          </div>
        </section>
        {!!run.evidence.length && <section className="agent-card">
          <h3>Research evidence</h3>
          {[...run.evidence].sort((a, b) => b.score - a.score).map(e => <article className="agent-evidence" key={e.url + e.observedAt}>
            <strong>{e.title || new URL(e.url).hostname}</strong>
            <p>{e.fit === "needs_research" ? "Needs research · insufficient verified facts" : `${e.fit === "fit" ? "Potential fit" : "Low fit"} · ${e.score}/100 · Verify the quoted evidence`}</p>
            <p>{e.quote || e.summary || "No usable page description."}</p>
            <a href={e.url} target="_blank" rel="noreferrer">Open source <ArrowUpRight size={14}/></a>
            <small>Observed {new Date(e.observedAt).toLocaleString()}</small>
            {run.status === "ready" && e.fit === "fit" && e.emails.filter(email => email.split("@")[1] === new URL(e.url).hostname.replace(/^www\./, "")).map(email =>
              <div className="agent-draft-option" key={email}><NeonButton action={() => prepareDraft(email, e.title)} disabled={busy || !!run.draft?.gmailStatus}>Prepare draft for {email}</NeonButton></div>)}
          </article>)}
          {run.model && <small>Qualified with Ollama · {run.model}</small>}
        </section>}
        {run.status === "ready" && <section className="agent-card">
          <h3>Approval B · CRM changes</h3>
          {run.crm ? <p><Check size={15} /> {run.crm.leadIds.length} record(s) saved. Operation {run.crm.operationId}.</p> : <>
            <p>Review each proposed new record. Existing or ambiguous matches are held for manual review.</p>
            {!workspace.health.agent?.crm && <p>CRM writes are disabled. You can still preview proposed fields.</p>}
            <NeonButton action={review} disabled={busy}>Review CRM fields</NeonButton>
            {proposal && (proposal.rows.length ? proposal.rows.map(row => <label key={row.source} className="agent-proposal">
              <span><input type="checkbox" disabled={!!row.blocked || busy || !workspace.health.agent?.crm}
                checked={selectedRows.includes(row.source)} onChange={e => setSelectedRows(list => e.target.checked ? [...list, row.source] : list.filter(n => n !== row.source))} />
                {row.blocked || "Create contact"}</span>
              <span>Name and company · {row.name}</span><span>Email · {row.email}</span><span>Website · {row.website}</span>
              <span>Notes · {row.notes}</span><span>Outreach approval · Pending</span>
            </label>) : <p>No qualified, sourced contacts were proposed.</p>)}
            {!!selectedRows.length && <NeonButton action={commit} disabled={busy}>Approve selected CRM changes</NeonButton>}
          </>}
        </section>}
        {(draft.recipient || run.draft) && <section className="agent-card">
          <h3>Approval C · Exact email draft</h3>
          {draft.recipient ? <form onSubmit={approveDraft}>
            <label>Mailbox<select required value={draft.mailbox} onChange={e => setDraft({ ...draft, mailbox: e.target.value })}>
              <option value="">Choose a mailbox</option>
              {workspace.state.mailboxes.filter(m => m.provider === "gmail" || workspace.health.mode === "demo").map(m => <option key={m.id}>{m.email}</option>)}
            </select></label>
            <label>Recipient<input readOnly value={draft.recipient} /></label>
            <label>Subject<input required maxLength={150} value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} /></label>
            <label>Body<textarea required rows={6} maxLength={3000} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
            <NeonButton submit disabled={busy || !draft.mailbox}>Approve exact draft</NeonButton>
          </form> : run.draft && <>
            <p>From {run.draft.mailbox} · To {run.draft.recipient}</p><strong>{run.draft.subject}</strong>
            <p className="agent-draft-text">{run.draft.body}</p>
            <NeonButton disabled={busy || !canCopy || !navigator.clipboard} action={() => {
              const approved = run.draft;
              if (approved) void perform(async () => {
                await navigator.clipboard.writeText(`${approved.subject}\n\n${approved.body}`);
                setNotice("Subject and body copied. Review and send from your mailbox.");
              });
            }}>Copy approved draft</NeonButton>
            {!navigator.clipboard && <p>Select and copy the draft text directly in this browser.</p>}
            {!canCopy && !run.draft.gmailStatus && <p>Approval expired. Prepare and review the draft again.</p>}
            {run.draft.gmailStatus === "saved" && <p><Check size={15} /> Saved in Gmail Drafts. Open Gmail to review and send it.</p>}
            {run.draft.gmailStatus === "saving" && <p>Gmail draft creation is in progress.</p>}
            {run.draft.gmailStatus === "uncertain" && <p>Needs reconciliation. Check Gmail Drafts before using the manual copy.</p>}
            {gmailEnabled && <div className="agent-actions">
              {!run.draft.gmailStatus && (gmail?.email === approvedMailbox && gmail?.connected
                ? <NeonButton action={() => gmailAction("gmail")} disabled={busy || !canCopy}>Save approved draft to Gmail</NeonButton>
                : <NeonButton action={connectGmail} disabled={busy}>Authorize Gmail drafts</NeonButton>)}
              {run.draft.gmailStatus === "uncertain" && <NeonButton action={() => gmailAction("reconcile")} disabled={busy}>Check Gmail for saved draft</NeonButton>}
            </div>}
            {gmailEnabled && gmail?.email === approvedMailbox && !gmail?.connected && <small>OAuth callback · {gmail?.redirectUri}</small>}
          </>}
        </section>}
      </>}
      <section className="agent-card agent-linkedin">
        <h3>Manual LinkedIn research</h3>
        <p>Open your own browser session. Use the existing Find prospects workflow to stage LinkedIn profiles.</p>
        <a href={search.href} target="_blank" rel="noreferrer">Open LinkedIn people search <ArrowUpRight size={15}/></a>
      </section>
      </>}
    </div>
  </dialog>;
}
