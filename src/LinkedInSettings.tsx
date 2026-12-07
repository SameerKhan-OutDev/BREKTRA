import { useEffect, useState } from "react";
import { Check, Database, ExternalLink, Link2, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import type { Workspace } from "../shared/types";
import { featureApi as api, usePermission, type Action } from "./access";
import { LinkedInGuide, type LinkedInSetupConfig } from "./LinkedInGuide";

import { LinkedInSetupLink } from "./LinkedInSetupLink";
import { LinkedInOutreachSetup } from "./LinkedInOutreachSetup";

export function LinkedInSettings({ workspace: { state: s, health: h, auth }, action, busy }: { workspace: Workspace; action: Action; busy: boolean }) {
  const manage = usePermission("manage"), operate = usePermission("operate");
  const [config, setConfig] = useState<LinkedInSetupConfig | null>(null);
  const [error, setError] = useState(""), [clientId, setClientId] = useState(""), [clientSecret, setClientSecret] = useState("");
  const [target, setTarget] = useState("");
  const result = new URLSearchParams(location.search).get("linkedin");
  useEffect(() => { api("/linkedin/config").then(setConfig).catch((e) => setError(e.message)); }, []);
  const connect = (accountId?: string) => action(async () => {
    const { url } = await api("/linkedin/connect", "POST", accountId ? { accountId } : {});
    location.assign(url);
  });
  const connectionOrigin = config ? new URL(config.redirectUri).origin : "";
  const connectionSettingsUrl = connectionOrigin && connectionOrigin !== location.origin ? `${connectionOrigin}/#settings` : "";
  const persistent = h.sheets.connected;
  const accounts = s.accounts.filter((a) => a.linkedin);
  const ownConnected = accounts.some((a) => a.linkedin && a.linkedin.ownerId === auth?.user?.id && a.linkedin.status === "connected" && Date.parse(a.linkedin.expiresAt) > Date.now());
  const unused = s.accounts.filter((a) => a.status !== "demo" && !a.linkedin);
  const refreshConfig = async () => { try { setConfig(await api("/linkedin/config")); setError(""); } catch (e) { setError(e instanceof Error ? e.message : "LinkedIn setup status is unavailable."); throw e; } };
  return <section className="panel workspace-setup linkedin-settings-card" aria-labelledby="linkedin-accounts-heading">
    <header className="panel-header">
      <div className="linkedin-settings-heading">
        <span className="linkedin-settings-icon"><Link2 size={20} aria-hidden="true" /></span>
        <div><h2 id="linkedin-accounts-heading">LinkedIn accounts</h2><p>Connect and manage the LinkedIn identity you use in BREKTRA.</p></div>
      </div>
      <span className={`badge ${ownConnected ? "green" : "neutral"}`}>{ownConnected ? "Connected" : "Account connection"}</span>
    </header>
    <div className="linkedin-settings-body">
    {result === "connected" && ownConnected && <p role="status" className="note">LinkedIn account connected. Campaigns stay paused until you restart them.</p>}
    {result === "failed" && <p role="alert" className="feature-error">LinkedIn connection was not completed. Retry from this page using the same account when reconnecting. Your administrator can check app permissions, callback URL and workspace access.</p>}
    {error && <div role="alert" className="feature-error"><p>{error}</p><button className="button" disabled={busy} onClick={() => void action(refreshConfig)}>Retry setup check</button></div>}
    <div className="linkedin-settings-block">
      <div className="linkedin-readiness">
        <div><span className="linkedin-settings-icon">{persistent ? <Check size={17} /> : <Database size={17} />}</span>
          <div><strong>Sheets workspace</strong><p>{persistent ? "Ready for LinkedIn accounts" : "Complete Real workspace setup above"}</p></div></div>
        <div><span className="linkedin-settings-icon">{ownConnected ? <Check size={17} /> : <UserRound size={17} />}</span>
          <div><strong>Your LinkedIn identity</strong><p>{ownConnected ? "Account connected" : "Connect the account you use for campaigns"}</p></div></div>
      </div>
      {config && !config.configured && <p className="feature-help">An administrator needs to complete the developer app setup below before you can connect.</p>}
      {operate && connectionSettingsUrl && <div className="feature-actions">
        <a className="button" href={connectionSettingsUrl}>Open Settings on the host PC <ExternalLink size={15} /></a>
      </div>}
      {operate && !connectionSettingsUrl && <div className="linkedin-settings-toolbar">
      {manage && unused.length > 0 && <label className="field"><span>Account to connect</span><select value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Add an account automatically</option>{unused.map((a) => <option key={a.id} value={a.id}>{a.name} (existing label)</option>)}</select></label>}
      <button className="button primary" disabled={busy || !persistent || !config?.configured} onClick={() => void connect(target || undefined)}>Connect LinkedIn <ExternalLink size={15}/></button>
      </div>}
    </div>
    {accounts.length > 0 && <section className="linkedin-settings-block" aria-label="Workspace LinkedIn accounts">
      <h3>Workspace accounts</h3>
      <ul className="linkedin-settings-list">{accounts.map((a) => {
      const own = a.linkedin!.ownerId === auth?.user?.id, expired = Date.parse(a.linkedin!.expiresAt) <= Date.now();
      const connected = a.linkedin!.status === "connected" && !expired;
      return <li className="linkedin-settings-account" key={a.id}>
        <div className="linkedin-settings-heading">
          <span className="avatar" aria-hidden="true">{a.initials || <UserRound size={16} />}</span>
          <div><strong>{a.name}</strong><p>{own ? "Your account" : s.members.find((m) => m.id === a.linkedin!.ownerId)?.name || "Workspace member"} · Last checked {new Date(a.linkedin!.checkedAt).toLocaleString()}</p></div>
        </div>
        <span className={`badge ${connected ? "green" : a.linkedin!.status === "disconnected" ? "neutral" : "orange"}`}>{connected ? "Connected" : a.linkedin!.status === "disconnected" ? "Disconnected" : "Reconnect needed"}</span>
        {own && operate && <div className="feature-actions"><button className="button" disabled={busy || !persistent || !config?.configured || !!connectionSettingsUrl} onClick={() => void connect(a.id)}>Reconnect</button><button className="button" disabled={busy || !persistent || a.linkedin!.status === "disconnected"} onClick={() => void action(async () => { const r = await api(`/linkedin/accounts/${a.id}/check`, "POST"); if (!r.connected) throw new Error("LinkedIn needs reconnection or another check. Campaigns have been paused."); }, "LinkedIn connection checked.")}><RefreshCw size={14}/>Check</button><button className="button" disabled={busy || !persistent || a.linkedin!.status === "disconnected"} onClick={() => void action(() => api(`/linkedin/accounts/${a.id}/disconnect`, "POST"), "LinkedIn disconnected locally. Campaigns paused; you can also remove BREKTRA in LinkedIn's permitted services.")}>Disconnect</button></div>}
      </li>;
    })}</ul></section>}
    <LinkedInGuide key={`${s.companies[0]?.id || "workspace"}:${auth?.user?.id || "local-owner"}`} workspace={{state:s,health:h,auth}} config={config} connectionSettingsUrl={connectionSettingsUrl} refreshConfig={refreshConfig} connect={() => connect(target || s.accounts.find((a) => a.linkedin?.ownerId === auth?.user?.id)?.id || undefined)} action={action} busy={busy}/>
    <div className="linkedin-settings-options">
    {manage && <details className="oauth-setup"><summary>Administrator: one-time LinkedIn setup</summary><p className="feature-help">Create a LinkedIn developer app, enable “Sign In with LinkedIn using OpenID Connect”, and register this exact callback. Use the same app for every teammate.</p><LinkedInSetupLink/><p className="feature-help">Enable Sign In with LinkedIn using OpenID Connect in Products.</p><LinkedInSetupLink section="Products"/><p className="feature-help">In Auth, add this exact authorized redirect URL, then copy your Client ID and Client secret into the fields below.</p><LinkedInSetupLink section="Auth"/><code className="feature-code">{config?.redirectUri || "Loading callback…"}</code><form className="feature-fields" onSubmit={(e) => { e.preventDefault(); void action(async () => { await api("/linkedin/config", "PUT", { clientId, clientSecret }); setClientSecret(""); setClientId(""); setConfig(await api("/linkedin/config")); }, "LinkedIn application configured privately."); }}><label className="field"><span>Client ID</span><input required minLength={5} maxLength={300} autoComplete="off" value={clientId} onChange={(e) => setClientId(e.target.value)}/></label><label className="field"><span>Client secret</span><input type="password" required minLength={8} maxLength={500} autoComplete="new-password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)}/></label><button className="button" disabled={busy}>Save private configuration</button></form></details>}
    <LinkedInOutreachSetup manage={manage} />
    <details className="oauth-setup">
      <summary>LinkedIn Lead Sync API</summary>
      <p className="feature-help">Lead Sync brings in responses people submit through supported LinkedIn Lead Gen Forms, such as a form attached to a LinkedIn ad. BREKTRA does not sync these submissions yet.</p>
      {manage && <>
        <ol className="linkedin-checklist">
          <li>Open your LinkedIn developer app and go to Products.</li>
          <li>Find Lead Sync API and select Request access. Complete LinkedIn’s application and wait for approval.</li>
          <li>Confirm your team has access to the ad account and Page that own the form. Keep a test form available for verifying a future integration.</li>
        </ol>
        <LinkedInSetupLink section="Products" />
      </>}
      <a className="button" href="https://learn.microsoft.com/en-us/linkedin/marketing/lead-sync/leadsync" target="_blank" rel="noreferrer">Lead Sync documentation <ExternalLink size={14}/></a>
    </details>
    </div>
    <div className="note"><ShieldCheck size={16}/><span>API invitations, messaging, and reply sync need separate approval from LinkedIn. The Windows browser preview has its own controls below.</span></div>
    </div>
  </section>;
}
