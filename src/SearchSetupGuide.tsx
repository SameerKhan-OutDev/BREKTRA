import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Box, Check, ExternalLink, Globe2, Link2, Loader2, Play, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { downloadableModels, type SetupStatus } from "../shared/setup";
import { featureApi as api } from "./access";
import { useSetupProgress } from "./setupProgress";
import "./search-setup.css";

const route = "/setup/public-search";
const steps = ["Choose setup", "Connect search", "Prepare local AI", "Ready"] as const;
const illustrations = [Globe2, Link2, Sparkles, Check];
const captions = ["Private web search", "Verify search results", "Check evidence locally", "Ready to find prospects"];
type DockerStatus = "missing" | "stopped" | "windows-containers" | "ready" | "unsupported";
type Options = { editable: boolean; docker: DockerStatus };
const dockerDetails: Record<DockerStatus, string> = {
  missing: "Install Docker Desktop, finish its Windows setup, then check again here.",
  stopped: "Open Docker Desktop and wait for its engine to start.",
  "windows-containers": "Switch Docker Desktop to Linux containers, then check again.",
  ready: "Docker is ready. BREKTRA can download the official SearXNG image and start a private container for this installation.",
  unsupported: "Automatic container setup is available on Windows with Docker Desktop. You can still connect an existing instance.",
};

export function SearchSetupGuide({ owner, refresh, trySearch }: {
  owner: string;
  refresh: () => Promise<void>;
  trySearch: () => void;
}) {
  const storageKey = `brektra.search-guide.v1:${owner}`;
  const [progress, remember] = useSetupProgress("search", storageKey);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [path, setPath] = useState<"existing" | "local">("existing");
  const [options, setOptions] = useState<Options>();
  const [url, setUrl] = useState("");
  const [checked, setChecked] = useState<{ results: number; at: number }>();
  const [setup, setSetup] = useState<SetupStatus>();
  const [model, setModel] = useState("");
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentTask = useRef(false);
  const Illustration = illustrations[step];
  const ready = setup?.ai.connected && setup.ai.models.includes(setup.ai.model);
  const downloading = setup?.download?.status === "downloading";
  const models = [...new Set([...downloadableModels, ...(setup?.ai.models || [])])];
  const selectedModel = model || (setup && models.includes(setup.ai.model) ? setup.ai.model : downloadableModels[0]);

  function go(next: number) {
    setError("");
    setStep(next);
    remember(next === 3 ? "complete" : next > 0 ? path : "started");
  }
  async function task(label: string, run: () => Promise<void>) {
    if (currentTask.current) return;
    currentTask.current = true;
    setError("");
    setWorking(label);
    try { await run(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Setup could not finish. Try again."); }
    finally { currentTask.current = false; setWorking(""); }
  }
  async function checkOptions() {
    const next = await api<Options>(`${route}/options`);
    setOptions(next);
    if (!next.editable) setStep(0);
  }
  async function check(address: string) {
    const verified = await api<{ url: string; results: number }>(`${route}/check`, "POST", { url: address });
    setUrl(verified.url);
    setChecked({ results: verified.results, at: Date.now() });
    return verified.url;
  }
  function start() {
    if (step === 3) setStep(0);
    else if (!step && (progress === "existing" || progress === "local")) {
      setPath(progress);
      setStep(1);
    }
    setOpen(true);
    void task("Checking setup options…", checkOptions);
  }
  function choose(next: "existing" | "local") {
    setPath(next);
    setError("");
    setStep(1);
    remember(next);
  }
  function pause() {
    setOpen(false);
    if (!progress) remember("started");
  }
  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    dialog.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [open, step]);
  useEffect(() => {
    if (!open || step !== 2) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const status = await api<SetupStatus>("/setup", "GET", undefined, controller.signal);
        if (!controller.signal.aborted) setSetup(status);
      } catch { /* Keep the last status visible while retrying. */ }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 2400);
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [open, step]);

  function test(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void task("Testing SearXNG…", async () => { await check(url); go(2); });
  }
  function prepareModel() {
    void task("Preparing the model…", async () => {
      const installed = setup?.ai.models.includes(selectedModel);
      await api(`/setup/ollama/${installed ? "model" : "pull"}`, "POST", { model: selectedModel });
      setSetup(await api<SetupStatus>("/setup"));
    });
  }
  function enable() {
    void task("Saving and enabling search…", async () => {
      const address = !checked || Date.now() - checked.at > 240000 ? await check(url) : url;
      try { await api(`${route}/connect`, "POST", { url: address }); }
      catch (cause) { setChecked(undefined); throw cause; }
      go(3);
      await refresh();
    });
  }
  return <>
    <div className="li-guide-invitation search-guide-invitation">
      <span className="li-guide-invitation-icon"><Globe2 size={22} /></span>
      <div><strong>Set up private web search</strong><p>Connect SearXNG and prepare Ollama. No search API key required.</p></div>
      <div className="feature-actions">
        <button className="button primary" onClick={start}><Play size={14} />{progress === "complete" ? "Open walkthrough" : progress ? "Resume walkthrough" : "Start walkthrough"}</button>
        {!progress && <button className="button li-guide-skip" onClick={() => remember("started")}>Skip for now</button>}
      </div>
    </div>
    <dialog ref={dialog} className="li-guide-dialog search-guide" aria-labelledby="search-guide-title"
      onCancel={event => { event.preventDefault(); pause(); }}>
      <header className="li-guide-header"><span>PUBLIC WEB SEARCH WALKTHROUGH</span>
        <button className="icon-button" aria-label="Close walkthrough" onClick={pause}><X size={20} /></button>
      </header>
      <div className="li-guide-progress"><span>Step {step + 1} of {steps.length}</span>
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={step + 1}>
          <i style={{ width: `${(step + 1) / steps.length * 100}%` }} />
        </div><span>SearXNG setup</span>
      </div>
      <div className="li-guide-layout">
        <div className="search-guide-art" key={`art-${step}`} aria-hidden="true">
          <span className="search-guide-orbit"><Illustration size={33} /></span>
          <strong>{captions[step]}</strong>
          <div className="search-guide-dots">{steps.map((label, index) => <i key={label} data-active={index <= step} />)}</div>
        </div>
        <div className="li-guide-content" key={`content-${step}`}>
          <h2 id="search-guide-title" tabIndex={-1} ref={heading}>{steps[step]}</h2>
          {step === 0 && <>
            <p>Use a private instance you control or let BREKTRA start one on this PC with Docker Desktop.</p>
            {options?.editable === false ? <p className="feature-help">This connection is managed by the server launch environment.</p> :
              <div className="search-guide-choices">
                <button type="button" disabled={!options || !!working} onClick={() => choose("local")}>
                  <Box size={20} /><span><strong>Run on this PC</strong><small>Set up a private Docker container.</small></span><ArrowRight size={16} />
                </button>
                <button type="button" disabled={!options || !!working} onClick={() => choose("existing")}>
                  <Link2 size={20} /><span><strong>Connect an existing instance</strong><small>Use a local or private LAN address.</small></span><ArrowRight size={16} />
                </button>
              </div>}
            {!options && !working && <button className="button" onClick={() => void task("Checking setup options…", checkOptions)}>Retry setup check</button>}
          </>}
          {step === 1 && path === "local" && <>
            <p>{options ? dockerDetails[options.docker] : "Checking Docker Desktop on the BREKTRA host."}</p>
            <div className="feature-actions">
              {options?.docker === "missing" && <a className="button primary" href="https://docs.docker.com/desktop/setup/install/windows-install/" target="_blank" rel="noreferrer">Install Docker Desktop <ExternalLink size={14} /></a>}
              {options?.docker === "stopped" && <button className="button primary" disabled={!!working} onClick={() => void task("Opening Docker Desktop…", async () => {
                await api(`${route}/docker/open`, "POST"); await checkOptions();
              })}><Play size={14} /> Open Docker Desktop</button>}
              {options?.docker === "ready" && <button className="button primary" disabled={!!working} onClick={() => void task("Starting private SearXNG and testing results…", async () => {
                const started = await api<{ url: string }>(`${route}/docker/start`, "POST", { confirmed: true });
                setUrl(started.url);
                await check(started.url);
                go(2);
              })}><Play size={14} /> Start and test SearXNG</button>}
              <button className="button" disabled={!!working} onClick={() => void task("Checking Docker…", checkOptions)}><RefreshCw size={14} /> Check Docker</button>
            </div>
            <p className="feature-help">The container binds to this PC only. Docker may download the image the first time.</p>
          </>}
          {step === 1 && path === "existing" && <>
            <p>Enter the base address of your private SearXNG service. BREKTRA runs the test from the host PC.</p>
            <form className="feature-fields" onSubmit={test}>
              <label className="field"><span>SearXNG address</span>
                <input type="url" required maxLength={250} placeholder="http://127.0.0.1:8080" value={url}
                  onChange={event => { setUrl(event.target.value); setChecked(undefined); }} disabled={!!working} />
              </label>
              <button className="button primary" disabled={!!working || !url.trim()}><Search size={15} /> Test connection</button>
            </form>
            <details><summary>How to enable JSON search</summary>
              <p>Add <code>json</code> to <code>search.formats</code> in SearXNG’s <code>settings.yml</code>, then restart that service.</p>
              <a className="button" href="https://docs.searxng.org/dev/search_api.html" target="_blank" rel="noreferrer">SearXNG documentation <ExternalLink size={14} /></a>
            </details>
          </>}
          {step === 2 && <>
            <div className="li-guide-check"><Check size={16} /><div><strong>SearXNG returned search results</strong>
              <p>{checked ? `${checked.results} usable ${checked.results === 1 ? "result" : "results"} in the sample query.` : "BREKTRA will recheck the connection before enabling search."}</p>
            </div></div>
            <div className="li-guide-check">{ready ? <Check size={16} /> : <Sparkles size={16} />}
              <div><strong>{ready ? "Local model ready" : "Ollama checks search evidence"}</strong>
                <p>{ready ? setup?.ai.model : setup?.ai.detail || "Checking the local Ollama service…"}</p></div>
            </div>
            {setup && !setup.ai.connected && <div className="feature-actions search-guide-actions">
              <button className="button primary" disabled={!!working || !setup.local} onClick={() => void task("Starting Ollama…", async () => {
                await api("/setup/ollama/start", "POST"); setSetup(await api<SetupStatus>("/setup"));
              })}><Play size={14} /> Start Ollama</button>
              <a className="button" href="https://ollama.com/download/windows" target="_blank" rel="noreferrer">Install Ollama <ExternalLink size={14} /></a>
            </div>}
            {setup?.ai.connected && !ready && <div className="feature-fields search-guide-actions">
              <label className="field"><span>Ollama model</span><select value={selectedModel} disabled={!!working || downloading} onChange={event => setModel(event.target.value)}>
                {models.map(name => <option value={name} key={name}>{name}{setup.ai.models.includes(name) ? " · installed" : ""}</option>)}
              </select></label>
              <button className="button" disabled={!!working || downloading || !setup.local} onClick={prepareModel}>
                {setup.ai.models.includes(selectedModel) ? "Use this model" : "Download and select model"}
              </button>
            </div>}
            {setup?.download && !ready && <div className="search-guide-actions" role="status">
              <p>{setup.download.detail}</p>
              {downloading && <>
                <progress aria-label="Model download progress" max={setup.download.total || undefined}
                  value={setup.download.total ? Math.min(setup.download.completed, setup.download.total) : undefined} />
                <button className="button" disabled={!!working} onClick={() => void task("Cancelling download…", async () => { await api("/setup/ollama/cancel", "POST"); })}>Cancel download</button>
              </>}
            </div>}
            {setup && !setup.local && !ready && <p className="feature-help">The launch environment manages Ollama. Prepare its configured model on the host to continue.</p>}
          </>}
          {step === 3 && <>
            <div className="li-guide-check"><Check size={18} /><div><strong>Public Web Search is enabled</strong>
              <p>BREKTRA saved the verified SearXNG connection and applied it immediately.</p></div></div>
            <p className="search-guide-actions">Search from Leads or the AI Agent. Review supporting sources before adding prospects to Sheets.</p>
          </>}
          {working && <p className="search-guide-status" role="status"><Loader2 className="spin" size={16} />{working}</p>}
          {error && <p className="feature-error" role="alert">{error}</p>}
        </div>
      </div>
      <footer className="li-guide-footer">
        <button className="button li-guide-skip" onClick={pause}>{step === 3 ? "Close" : "Pause walkthrough"}</button>
        <div className="feature-actions">
          {step > 0 && step < 3 && <button className="button" disabled={!!working} onClick={() => go(step - 1)}><ArrowLeft size={14} /> Back</button>}
          {step === 2 && <button className="button primary" disabled={!ready || !!working} onClick={enable}>Enable Public Web Search <ArrowRight size={14} /></button>}
          {step === 3 && <button className="button primary" disabled={!!working} onClick={() => { pause(); trySearch(); }}>Try a prospect search <Search size={15} /></button>}
        </div>
      </footer>
    </dialog>
  </>;
}
