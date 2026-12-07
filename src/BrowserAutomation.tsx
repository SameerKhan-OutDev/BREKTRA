import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, CirclePause, Layers3, Monitor, Play, Plus, Settings2, ShieldCheck, Square, Zap } from "lucide-react";
import type { Campaign, Workspace } from "../shared/types";
import { featureApi as api, usePermission } from "./access";

interface Preferences {
  mode: "off" | "approve" | "automatic";
  warnings: boolean;
  acknowledged: boolean;
  accountId: string;
  accountUrl: string;
}
interface Status {
  preferences: Preferences;
  available: boolean;
  open: boolean;
  workspaceIssue: string;
  sources: Record<string, { eligibleCount: number; reason: string }>;
  leadSources: Record<string, number>;
  run: { phase: "working" | "approval" | "stopped" | "finished"; detail: string; lead: string; done: number; approvalId?: string } | null;
}
const modes = [
  { value: "off", title: "Off", detail: "Disable invitation runs", icon: CirclePause },
  { value: "approve", title: "Approve each invitation", detail: "Review each profile before sending", icon: ShieldCheck },
  { value: "automatic", title: "Automatic after start", detail: "Process a batch you explicitly start", icon: Zap },
] as const;
const phaseLabels = {
  working: "In progress", approval: "Needs approval", stopped: "Stopped", finished: "Finished",
} as const;
const path = "/browser-automation";

type Props = {
  workspace: Workspace;
  settings: () => void;
  leads: () => void;
  editProfile: (profile: Campaign) => void;
  createProfile: () => void;
};

export function BrowserAutomation(props: Props) {
  const { workspace } = props;
  const operate = usePermission("operate");
  const local = operate && workspace.auth?.required && !workspace.health.hosted &&
    ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
  return local ? <BrowserControls {...props} /> : <section className="panel browser-host-note">
    <Monitor size={24} />
    <div><h2>Open BREKTRA on the host PC</h2>
      <p>Browser Automation uses an authenticated session on the Windows PC running BREKTRA.</p></div>
  </section>;
}

function BrowserControls({ workspace, settings, leads, editProfile, createProfile }: Props) {
  const [status, setStatus] = useState<Status>();
  const [draft, setDraft] = useState<Preferences>();
  const [source, setSource] = useState<"campaigns" | "profiles">("campaigns");
  const [campaignId, setCampaignId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [listId, setListId] = useState("");
  const [limit, setLimit] = useState(1);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let mounted = true;
    function read() {
      void api<Status>(path).then(next => {
        if (mounted) { setStatus(next); setDraft(current => current ?? next.preferences); }
      }).catch((failure: Error) => { if (mounted) setError(failure.message); });
    }
    if (busy) return;
    read();
    const timer = setInterval(read, 2500);
    return () => { mounted = false; clearInterval(timer); };
  }, [busy]);

  async function perform(suffix: string, method: string, data?: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(path + suffix, method, data);
      const next = await api<Status>(path);
      setStatus(next);
      if (method === "PUT") { setDraft(next.preferences); setSaved(true); }
      setConfirm(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Browser operation failed.");
    } finally { setBusy(false); }
  }

  const active = status?.run?.phase === "working" || status?.run?.phase === "approval";
  const ownedAccounts = workspace.state.accounts.filter(account => workspace.auth?.user &&
    account.linkedin?.ownerId === workspace.auth.user.id);
  const accounts = ownedAccounts.filter(account => account.linkedin?.status === "connected" &&
    Date.parse(account.linkedin.expiresAt) > Date.now());
  const campaigns = workspace.state.campaigns.filter(campaign => !campaign.browserOnly);
  const profiles = workspace.state.campaigns.filter(campaign => campaign.browserOnly &&
    ownedAccounts.some(account => account.id === campaign.accountId));
  const options = source === "campaigns" ? campaigns : profiles;
  const selected = options.find(candidate => candidate.id === (source === "campaigns" ? campaignId : profileId));
  const baseReadiness = selected && status?.sources[selected.id];
  const runListId = selected?.browserOnly ? listId || selected.sourceId : selected?.sourceId;
  const runList = workspace.state.sources.find(item => item.id === runListId);
  const eligibleCount = selected?.browserOnly ? status?.leadSources[runListId ?? ""] ?? 0 : baseReadiness?.eligibleCount ?? 0;
  const blocker = baseReadiness?.reason || (selected?.browserOnly ?
    !runList ? "Choose a lead list for this run." : !eligibleCount ? "Approve leads with LinkedIn profiles marked Not connected in Leads." : "" : "");
  const enabled = !!status && status.preferences.mode !== "off";
  const accountReady = accounts.some(account => account.id === status?.preferences.accountId);
  const ready = enabled && accountReady && status.open && baseReadiness && !blocker && !status.workspaceIssue;
  const dirty = !!draft && !!status && JSON.stringify(draft) !== JSON.stringify(status.preferences);

  return <div className="browser-page feature-reveal">
    {error && <div className="error-box" role="alert"><span>{error}</span>
      <button className="text-button" onClick={() => setError("")}>Dismiss</button></div>}
    {status?.run && <section className="panel browser-run-status">
      <div role="status" className="linkedin-run-summary">
        <div><strong>{status.run.lead || "Invitation run"}</strong><p>{status.run.detail}</p></div>
        <div className="feature-actions">
          <span className={`badge ${active ? "green" : status.run.phase === "stopped" ? "orange" : "neutral"}`}>{phaseLabels[status.run.phase]}</span>
          <span className="badge neutral">{status.run.done} confirmed pending</span>
        </div>
      </div>
      {active && <div className="feature-actions">
        {status.run.phase === "approval" && <button className="button primary" disabled={busy}
          onClick={() => void perform("/approve", "POST", { approvalId: status.run?.approvalId })}>Approve this invitation</button>}
        <button className="button" disabled={busy} onClick={() => void perform("/stop", "POST")}><Square size={14} /> Stop run</button>
      </div>}
    </section>}
    <div className="browser-layout">
      <section className="panel browser-invitations" aria-labelledby="linkedin-run-heading">
        <header className="panel-header">
          <div><h2 id="linkedin-run-heading">Invitation run</h2><p>Choose where to pull approved leads for this batch.</p></div>
          <span className="badge neutral">Windows preview</span>
        </header>
        <div className="browser-panel-body">
          <div className="feature-source-switch" role="group" aria-label="Invitation source type">
            <button type="button" aria-pressed={source === "campaigns"} disabled={active || busy} onClick={() => { setSource("campaigns"); setConfirm(false); }}>
              <Layers3 size={16} /> Lead campaigns
            </button>
            <button type="button" aria-pressed={source === "profiles"} disabled={active || busy} onClick={() => { setSource("profiles"); setConfirm(false); }}>
              <Monitor size={16} /> Browser profiles
            </button>
          </div>
          <form className="browser-run-form" onSubmit={event => {
            event.preventDefault();
            if (selected && ready && !dirty) void perform("/start", "POST", {
              campaignId: selected.id, sourceId: selected.browserOnly ? runListId : undefined, limit, confirm,
            });
          }}>
            <fieldset disabled={busy || active}>
              <div className="browser-source-fields feature-reveal" key={source}>
                <label className="field"><span>{source === "campaigns" ? "Lead campaign" : "Browser invitation profile"}</span>
                  <select required value={selected?.id ?? ""} onChange={event => {
                    (source === "campaigns" ? setCampaignId : setProfileId)(event.target.value);
                    setListId("");
                    setConfirm(false);
                  }}>
                    <option value="">{source === "campaigns" ? "Choose a lead campaign" : "Choose a browser profile"}</option>
                    {options.map(item => <option key={item.id} value={item.id}>{item.name}{item.browserOnly ? "" : ` · ${item.status}`}</option>)}
                  </select>
                </label>
                {source === "campaigns"
                  ? <p className="feature-help">{campaigns.length ? "Request and balanced campaigns can run here from draft, paused or running status." : "Campaigns you create in Campaigns will appear here."}</p>
                  : <>
                    {!profiles.length && <p className="feature-help">Save a browser profile to reuse a LinkedIn account and invitation limits.</p>}
                    <div className="feature-actions">
                      <button type="button" className="button" disabled={!ownedAccounts.length} onClick={createProfile}>
                        <Plus size={16} /> New browser profile
                      </button>
                      {selected && <button type="button" className="button" onClick={() => editProfile(selected)}>Edit profile</button>}
                    </div>
                    {!ownedAccounts.length && <button type="button" className="text-button" onClick={settings}>Connect your LinkedIn account <ArrowRight size={14} /></button>}
                    <button type="button" className="text-button" onClick={leads}>Open Lead Discovery <ArrowRight size={14} /></button>
                    {selected && <label className="field"><span>Lead list for this run</span>
                      <select required value={runList?.id ?? ""} onChange={event => { setListId(event.target.value); setConfirm(false); }}>
                        <option value="" disabled>Choose a lead list</option>
                        {workspace.state.sources.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </label>}
                  </>}
              </div>
              {selected && <div className="browser-source-summary feature-reveal" key={selected.id}>
                <div>
                  <strong>{runList?.name ?? "Lead list pending"}</strong>
                  <p>{workspace.state.accounts.find(item => item.id === selected.accountId)?.name} · {selected.dailyLimit} actions/day</p>
                </div>
                {baseReadiness && <span className={`badge ${eligibleCount ? "green" : "neutral"}`}>{eligibleCount} eligible</span>}
                {blocker && <p className="browser-source-reason">{blocker}</p>}
              </div>}
              <label className="field browser-limit"><span>Invitations this run</span>
                <input type="number" min={1} max={5} required value={limit} onChange={event => { setLimit(Number(event.target.value)); setConfirm(false); }} />
              </label>
              {status?.preferences.warnings && ready && !dirty && <label className="feature-check"><input type="checkbox" required
                checked={confirm} onChange={event => setConfirm(event.target.checked)} /> I checked the signed-in account and want to start this live run.</label>}
              {status?.workspaceIssue && <p className="note">{status.workspaceIssue}</p>}
              {!status?.workspaceIssue && status && !status.open && <p className="feature-help">Save an execution mode, then open and sign in to the dedicated browser.</p>}
              <div className="feature-actions"><button className="button primary" disabled={!ready || dirty}>
                <Play size={15} /> Start invitation run
              </button></div>
            </fieldset>
          </form>
        </div>
      </section>
      <section className="panel browser-settings" aria-labelledby="linkedin-browser-heading">
        <header className="panel-header"><div><h2 id="linkedin-browser-heading">Browser settings</h2><p>Set the account and approval mode for invitation runs.</p></div></header>
        <div className="browser-panel-body">
          {status && !status.available && <p className="note">Install Google Chrome or Microsoft Edge to open the dedicated window.</p>}
          {!status && !error && <p className="feature-help" role="status">Loading browser settings…</p>}
          {draft && <form onChange={() => setSaved(false)} onSubmit={event => { event.preventDefault(); void perform("", "PUT", draft); }}>
            <fieldset disabled={active || busy}>
              <legend className="field-label">Execution mode</legend>
              <div className="linkedin-browser-modes">
                {modes.map(({ value, title, detail, icon: Icon }) => <label className="linkedin-browser-mode" key={value}>
                  <input type="radio" name="linkedin-browser-mode" value={value} checked={draft.mode === value}
                    onChange={() => setDraft({ ...draft, mode: value })} />
                  <span className="linkedin-settings-icon"><Icon size={17} aria-hidden="true" /></span>
                  <span><strong>{title}</strong><small>{detail}</small></span>
                </label>)}
              </div>
              {draft.mode !== "off" && <div className="browser-settings-fields feature-reveal">
                <label className="field"><span>Your connected account</span>
                  <select required value={accounts.some(item => item.id === draft.accountId) ? draft.accountId : ""}
                    onChange={event => setDraft({ ...draft, accountId: event.target.value, accountUrl: "" })}>
                    <option value="">Choose your account</option>
                    {accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
                  </select>
                </label>
                {!accounts.length && <button type="button" className="text-button" onClick={settings}>Connect or renew your LinkedIn account <ArrowRight size={14} /></button>}
                <label className="field"><span>Your LinkedIn profile URL</span>
                  <input type="url" maxLength={500} required placeholder="https://www.linkedin.com/in/your-profile" value={draft.accountUrl}
                    onChange={event => setDraft({ ...draft, accountUrl: event.target.value })} />
                </label>
                <label className="feature-check"><input type="checkbox" checked={draft.warnings}
                  onChange={event => setDraft({ ...draft, warnings: event.target.checked })} /> Ask for confirmation before starting a run</label>
                <label className="feature-check"><input type="checkbox" required checked={draft.acknowledged}
                  onChange={event => setDraft({ ...draft, acknowledged: event.target.checked })} /> I understand that LinkedIn can restrict accounts for unauthorized automation.</label>
              </div>}
              <div className="feature-actions">
                <button className="button" disabled={!dirty || (draft.mode !== "off" && !accounts.length)}><Settings2 size={15} /> Save browser settings</button>
                {saved && <span className="linkedin-settings-saved" role="status"><CheckCircle2 size={15} /> Settings saved</span>}
              </div>
            </fieldset>
          </form>}
          {enabled && <div className="browser-window-actions feature-reveal">
            {status.open ? <button className="button" disabled={busy} onClick={() => void perform("/close", "POST")}><Square size={14} /> Close browser</button>
              : <button className="button" disabled={busy || dirty || !accountReady || !status.available || active}
                onClick={() => void perform("/open", "POST")}><Monitor size={15} /> Open dedicated browser</button>}
          </div>}
        </div>
      </section>
    </div>
    <div className="note"><ShieldCheck size={16} /><span>Challenges, LinkedIn warnings, unfamiliar controls and uncertain outcomes stop the run in every mode.</span></div>
  </div>;
}
