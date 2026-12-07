import { useEffect, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { featureApi as api, type Action } from "./access";
import { SearchSetupGuide } from "./SearchSetupGuide";

type Setting = { enabled: boolean; stopped?: boolean; providerConfigured?: boolean; provider?: "searxng" | "brave"; restartRequired: boolean; operatorManaged: boolean };
const features = {
  agent: { title: "BREKTRA AI Agent", description: "Enable the AI Agent for this installation.", icon: Sparkles },
  "public-search": { title: "Public Web Search", description: "Find prospects on the public web and check the results with Ollama.", icon: Search },
};

export function FeatureSwitch({ feature, searchSetup }: {
  feature: keyof typeof features;
  searchSetup?: { owner: string; action: Action; trySearch: () => void };
}) {
  const { title, description, icon: Icon } = features[feature];
  const endpoint = `/setup/${feature}`;
  const titleId = `${feature}-settings-title`;
  const [setting, setSetting] = useState<Setting>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    void api<Setting>(endpoint, "GET", undefined, request.signal).then(setSetting).catch(e => {
      if (!request.signal.aborted) setError(e.message);
    });
    return () => request.abort();
  }, [endpoint]);

  const toggle = async () => {
    if (!setting || saving) return;
    setSaving(true);
    setError("");
    try { setSetting(await api<Setting>(endpoint, "PUT", { enabled: !setting.enabled })); }
    catch (e) { setError(e instanceof Error ? e.message : `The ${title} setting could not be saved.`); }
    finally { setSaving(false); }
  };

  return <section className="panel workspace-setup" aria-labelledby={titleId}>
    <div className="panel-header">
      <div><h2 id={titleId}>{title}</h2><p>{description}</p></div>
      <button type="button" className="button" role="switch" aria-labelledby={titleId}
        aria-checked={setting?.enabled ?? false} disabled={!setting || saving || setting.operatorManaged || setting.providerConfigured === false}
        onClick={() => void toggle()}><Icon size={16} />{saving ? "Saving…" : setting ? setting.enabled ? "On" : "Off" : "Unavailable"}</button>
    </div>
    {setting?.operatorManaged && <p>The server launch environment controls this setting.</p>}
    {setting?.provider === "searxng" && <p className="feature-help">Provider · SearXNG. No search API key required.</p>}
    {setting?.provider === "brave" && <p className="feature-help">Provider · Brave Search.</p>}
    {setting?.providerConfigured === false && <p className="feature-help">
      Connect a private SearXNG instance to enable key-free web search.
    </p>}
    {setting?.stopped && <p>The server’s AI Agent stop switch is active.</p>}
    {setting?.restartRequired && <p className="setup-checked" role="status">
      Setting saved. Restart BREKTRA for this change to take effect. Use <strong>STOP BREKTRA</strong>, then <strong>START BREKTRA</strong>.
    </p>}
    {error && <p className="feature-error" role="alert">{error}</p>}
    {searchSetup && <SearchSetupGuide key={searchSetup.owner} owner={searchSetup.owner} trySearch={searchSetup.trySearch}
      refresh={async () => {
        await searchSetup.action(async () => setSetting(await api<Setting>(endpoint)), "Public Web Search is enabled.");
      }} />}
  </section>;
}
