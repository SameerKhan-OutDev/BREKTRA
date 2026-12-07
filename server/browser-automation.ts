import { Router } from "express";
import { z } from "zod";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { id, inWorkingHours, log, now, outboundCount, profileUrl } from "./domain.ts";
import { loopbackPeer } from "./network.ts";
import { chromiumExecutable, launchBrowser } from "./browser-window.ts";
import { prepareInvitation, sendInvitation, type BrowserTab } from "./browser-invite.ts";
import type { Campaign, State } from "../shared/types.ts";
import type { TeamAuth } from "./team.ts";
import type { Store } from "./store.ts";
import type { Secrets } from "./private-store.ts";
import { permits } from "../shared/outreach.ts";

const preferences = z.object({
  mode: z.enum(["off", "approve", "automatic"]),
  warnings: z.boolean(),
  acknowledged: z.boolean(),
  accountId: z.string().max(150),
  accountUrl: z.string().max(500),
}).strict();
type Preferences = z.infer<typeof preferences>;
type Run = {
  owner: string;
  phase: "working" | "approval" | "stopped" | "finished";
  detail: string;
  lead: string;
  done: number;
  stopped: boolean;
  approvalId?: string;
  approve?: (allowed: boolean) => void;
};
const defaults: Preferences = { mode: "off", warnings: true, acknowledged: false, accountId: "", accountUrl: "" };

function approvedLeads(state: State) {
  const occupied = new Set([
    ...state.jobs.filter(job => job.kind === "request" && !["failed", "cancelled"].includes(job.status)).map(job => job.leadId),
    ...state.outreachActions.filter(action => action.kind === "linkedin_request" &&
      !["rejected", "cancelled", "failed"].includes(action.status)).map(action => action.leadId),
  ]);
  return state.leads.filter(lead => !occupied.has(lead.id) && lead.outreachApproval === "approved" &&
    !lead.optedOut && !lead.repliedAt && lead.relationship === "not_connected" && !!lead.profileUrl);
}

function sourceIssue(state: State, campaign: Campaign, accountId: string) {
  if (campaign.mode === "pitching") return "This campaign is set to pitching only.";
  if (campaign.accountId !== accountId) return "Select and save this source’s LinkedIn account in Browser settings.";
  if (state.sequences.some(sequence => sequence.campaignId === campaign.id && sequence.enabled))
    return "Turn off this campaign’s sequence before using it for a browser run.";
  if (!inWorkingHours(campaign)) return "This source is outside its configured run window.";
  return "";
}

const dailyRequestCap = (campaign: Campaign) =>
  campaign.mode === "balanced" ? Math.ceil(campaign.dailyLimit / 2) : campaign.dailyLimit;

export function browserAutomation(store: Store, auth: TeamAuth, secrets: Secrets) {
  const router = Router();
  let window: { owner: string; accountId: string; browser: ReturnType<typeof launchBrowser>; tab: BrowserTab } | undefined;
  let opening = false;
  let run: Run | undefined;
  const config = async (owner: string) => preferences.catch(defaults).parse(await secrets.get(`browserAutomation.${owner}`));
  const connectedAccount = (state: State, owner: string, accountId: string) => {
    const account = state.accounts.find(account => account.id === accountId && account.linkedin?.ownerId === owner);
    if (account?.status !== "demo" && account?.linkedin?.status === "connected" &&
        Date.parse(account.linkedin.expiresAt) > Date.now()) return account;
  };
  const checkedAccount = (state: State, owner: string, accountId: string) => {
    const account = connectedAccount(state, owner, accountId);
    if (!account) throw new Error("Reconnect your own LinkedIn account first.");
    return account;
  };
  const workspaceIssue = () => !store.sheets ? "Connect a Sheets workspace to start live invitation runs."
    : store.changingWorkspace || store.syncError ? "Check the Sheets connection before starting a run." : "";
  function stop() {
    if (run) {
      run.stopped = true;
      run.approve?.(false);
    }
  }
  router.use("/browser-automation", (req, _res, next) => {
    if (auth.hosted || !auth.required || !loopbackPeer(req.socket.remoteAddress))
      throw Object.assign(new Error("Use an authenticated Windows host session for browser automation."), { status: 403 });
    auth.require(req, "operate");
    next();
  });
  router.get("/browser-automation", async (req, res) => {
    const owner = auth.require(req).id;
    const prefs = await config(owner);
    const active = run?.owner === owner ? run : undefined;
    const state = store.state;
    const eligible = approvedLeads(state);
    const counts = new Map<string, number>();
    for (const lead of eligible) {
      const key = `${lead.accountId}:\n${lead.sourceId}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const account = connectedAccount(state, owner, prefs.accountId);
    const blocked = workspaceIssue();
    const sources = Object.fromEntries(state.campaigns
      .filter(campaign => !campaign.browserOnly ||
        state.accounts.some(item => item.id === campaign.accountId && item.linkedin?.ownerId === owner))
      .map(campaign => {
        const eligibleCount = counts.get(`${campaign.accountId}:\n${campaign.sourceId}`) ?? 0;
        const reason = sourceIssue(state, campaign, prefs.accountId) ||
          (!account ? "Connect your own LinkedIn account to use this source." : "") ||
          (!eligibleCount && !campaign.browserOnly ? "Approve leads with LinkedIn profiles marked Not connected in Leads." : "") ||
          (outboundCount(state, campaign, "request") >= dailyRequestCap(campaign) ||
            (account && outboundCount(state, campaign, undefined, true) >= account.dailyBudget)
            ? "The daily invitation or account budget has been reached." : "");
        return [campaign.id, { eligibleCount, reason }];
      }));
    res.json({
      preferences: prefs,
      workspaceIssue: blocked,
      sources,
      leadSources: Object.fromEntries(state.sources.map(source => [source.id,
        counts.get(`${prefs.accountId}:\n${source.id}`) ?? 0])),
      available: !!chromiumExecutable(),
      open: !!window && window.owner === owner && !window.browser.closed,
      run: active ? { phase: active.phase, detail: active.detail, lead: active.lead, done: active.done, approvalId: active.approvalId } : null,
    });
  });
  router.put("/browser-automation", async (req, res) => {
    const owner = auth.require(req).id;
    if (opening || run?.phase === "working" || run?.phase === "approval") throw new Error("Stop the active browser run first.");
    const input = preferences.parse(req.body);
    if (input.mode !== "off") {
      if (!input.acknowledged) throw new Error("Acknowledge the LinkedIn account risk before enabling this mode.");
      checkedAccount(store.state, owner, input.accountId);
      input.accountUrl = profileUrl(input.accountUrl);
    }
    await secrets.set(`browserAutomation.${owner}`, input);
    if (window?.owner === owner && (input.mode === "off" || window.accountId !== input.accountId)) {
      await window.browser.close();
      window = undefined;
    }
    res.json({ ok: true });
  });
  router.post("/browser-automation/open", async (req, res) => {
    const owner = auth.require(req).id;
    const grant = auth.authorizationGrant(req);
    if (opening || run?.phase === "working" || run?.phase === "approval") throw new Error("A browser operation is already active.");
    if (window && !window.browser.closed) throw new Error("Close the dedicated browser window before opening another.");
    opening = true;
    try {
      const prefs = await config(owner);
      const executable = chromiumExecutable();
      if (!executable || prefs.mode === "off") throw new Error("Install Chrome or Edge and enable a browser mode first.");
      const account = checkedAccount(store.state, owner, prefs.accountId);
      const directory = resolve(".runtime", "browser-profiles", createHash("sha256").update(`${owner}:${account.id}`).digest("hex"));
      const browser = launchBrowser(executable, directory);
      try {
        let tab: BrowserTab | undefined;
        for (let attempt = 0; !tab && attempt < 12; attempt++) {
          if (browser.closed || !auth.activeAuthorization(grant, owner)) break;
          try { tab = await browser.tab(); } catch { await delay(250); }
        }
        if (!tab || !auth.activeAuthorization(grant, owner)) throw new Error("The dedicated browser could not start.");
        await tab.navigate("https://www.linkedin.com/feed/");
        window = { owner, accountId: account.id, browser, tab };
      } catch (error) { await browser.close(); throw error; }
    } finally { opening = false; }
    res.json({ ok: true });
  });
  router.post("/browser-automation/stop", (req, res) => {
    if (run?.owner === auth.require(req).id) stop();
    res.json({ ok: true });
  });
  router.post("/browser-automation/close", async (req, res) => {
    if (window?.owner === auth.require(req).id) {
      stop();
      await window.browser.close();
      window = undefined;
    }
    res.json({ ok: true });
  });
  router.post("/browser-automation/approve", (req, res) => {
    const { approvalId } = z.object({ approvalId: z.string().min(1) }).strict().parse(req.body);
    if (!run || run.owner !== auth.require(req).id || run.phase !== "approval" || run.approvalId !== approvalId || !run.approve)
      throw new Error("There is no invitation waiting for approval.");
    run.approve(true);
    res.json({ ok: true });
  });
  router.post("/browser-automation/start", async (req, res) => {
    const owner = auth.require(req).id, grant = auth.authorizationGrant(req);
    const { campaignId, sourceId, limit, confirm } = z.object({ campaignId: z.string().min(1),
      sourceId: z.string().min(1).optional(), limit: z.number().int().min(1).max(5), confirm: z.boolean() }).strict().parse(req.body);
    const prefs = await config(owner);
    const browser = window;
    if (prefs.mode === "off" || !prefs.acknowledged || (prefs.warnings && !confirm)) throw new Error("Enable a browser mode and confirm the run warning.");
    if (opening || run?.phase === "working" || run?.phase === "approval" || !browser || browser.browser.closed ||
        browser.owner !== owner || browser.accountId !== prefs.accountId) throw new Error("Open your dedicated browser and finish signing in first.");
    const epoch = store.workspaceEpoch;
    const selected = store.state.campaigns.find(c => c.id === campaignId);
    const runSourceId = selected?.browserOnly && sourceId ? sourceId : selected?.sourceId;
    const usableCampaign = (state: State) => {
      if (!auth.activeAuthorization(grant, owner) || store.workspaceEpoch !== epoch ||
          !state.members.some(member => member.id === owner && member.status === "active" && permits(member.role, "operate")))
        throw new Error("Session or workspace changed. Sign in and check Sheets before continuing.");
      const blocked = workspaceIssue();
      if (blocked) throw new Error(blocked);
      const account = checkedAccount(state, owner, prefs.accountId);
      const campaign = state.campaigns.find(c => c.id === campaignId && c.accountId === account.id);
      if (!campaign) throw new Error("Choose an invitation source assigned to this LinkedIn account.");
      if ((sourceId && !campaign.browserOnly) || !runSourceId || !state.sources.some(source => source.id === runSourceId))
        throw new Error("Choose a lead list for this run.");
      if (JSON.stringify(campaign) !== JSON.stringify(selected)) throw new Error("Invitation source settings changed. Review them before starting again.");
      const issue = sourceIssue(state, campaign, account.id);
      if (issue) throw new Error(issue);
      return { campaign, account };
    };
    const { campaign, account } = usableCampaign(store.state);
    const available = (state: State, leadId?: string) => approvedLeads(state).find(lead =>
      (!leadId || lead.id === leadId) && lead.sourceId === runSourceId && lead.accountId === campaign.accountId);
    if (!available(store.state)) throw new Error("No eligible approved leads in this invitation source.");
    const withinBudget = (state: State) => outboundCount(state, campaign, "request") < dailyRequestCap(campaign) &&
      outboundCount(state, campaign, undefined, true) < account.dailyBudget;
    if (!withinBudget(store.state)) throw new Error("Campaign or account action budget reached.");
    const active: Run = { owner, phase: "working", detail: "Checking the dedicated browser session.", lead: "", done: 0, stopped: false };
    run = active;
    res.json({ ok: true });
    const check = () => {
      if (active.stopped || browser.browser.closed) throw new Error("Browser run stopped.");
      usableCampaign(store.state);
    };
    let intent = "";
    void (async () => {
      try {
        while (active.done < limit) {
          check();
          const lead = available(store.state);
          if (!lead) break;
          active.lead = lead.name;
          active.detail = "Checking account and opening the next approved profile.";
          const url = profileUrl(lead.profileUrl);
          const page = await prepareInvitation(browser.tab, prefs.accountUrl, url, check);
          if (page.pending) throw new Error("This profile already shows a pending invitation. Reconcile the relationship in Leads.");
          if (prefs.mode === "approve") {
            active.phase = "approval";
            active.approvalId = id();
            active.detail = "Review the open profile, then approve this invitation.";
            const approved = await new Promise<boolean>(resolve => {
              const timer = setTimeout(() => active.approve?.(false), 120_000);
              active.approve = allowed => {
                clearTimeout(timer);
                active.approve = undefined;
                active.approvalId = undefined;
                active.phase = "working";
                resolve(allowed);
              };
            });
            if (!approved) throw new Error("Invitation approval expired or the run was stopped.");
            if ((await prepareInvitation(browser.tab, prefs.accountUrl, url, check)).pending)
              throw new Error("This profile now shows a pending invitation. Check Leads before continuing.");
          }
          active.detail = "Recording the invitation before interacting with LinkedIn.";
          intent = await store.change(state => {
            check();
            const { campaign, account } = usableCampaign(state);
            if (available(state, lead.id)?.profileUrl !== lead.profileUrl) throw new Error("Lead eligibility changed.");
            if (outboundCount(state, campaign, "request") >= dailyRequestCap(campaign) || outboundCount(state, campaign, undefined, true) >= account.dailyBudget)
              throw new Error("Campaign or account action budget reached.");
            const jobId = id(), at = now();
            state.jobs.push({ id: jobId, kind: "request", status: "running", intentAt: at, createdAt: at, updatedAt: at,
              campaignId, accountId: account.id, leadId: lead.id, sourceId: campaign.browserOnly ? runSourceId : undefined,
              detail: "Browser invitation intent recorded" });
            return jobId;
          });
          await sendInvitation(browser.tab, url, () => {
            check();
            const current = store.state.leads.find(row => row.id === lead.id);
            if (!current || current.accountId !== campaign.accountId || current.sourceId !== runSourceId ||
                current.optedOut || current.repliedAt || current.outreachApproval !== "approved" ||
                current.relationship !== "not_connected" || current.profileUrl !== lead.profileUrl)
              throw new Error("Lead eligibility changed during the invitation.");
          });
          await store.change(state => {
            const job = state.jobs.find(job => job.id === intent && job.status === "running");
            const current = state.leads.find(row => row.id === lead.id);
            if (!job || !current) throw new Error("Invitation record changed. Verify it in LinkedIn.");
            job.status = "completed"; job.updatedAt = now(); job.detail = "LinkedIn profile displayed Pending after the browser invitation";
            if (current.relationship === "not_connected") current.relationship = "pending";
            log(state, "Browser invitation pending", lead.name, "request", false, campaignId, lead.id);
          });
          intent = "";
          active.done++;
          if (active.done < limit) await delay(5000);
        }
        active.phase = "finished";
        active.detail = active.done ? "Browser run finished." : "No eligible approved leads in this invitation source.";
      } catch (error) {
        if (intent) await store.change(state => {
          const job = state.jobs.find(job => job.id === intent && job.status === "running");
          if (job) {
            job.status = "uncertain"; job.updatedAt = now(); job.detail = "Browser outcome unknown. Verify in LinkedIn before continuing.";
            log(state, "Browser invitation needs review", job.detail, "error", false, campaignId, job.leadId);
          }
        }).catch(() => {});
        active.phase = "stopped";
        active.detail = (error instanceof Error ? error.message : "Browser run stopped.") +
          (intent ? " An invitation may have been sent. Verify it in LinkedIn before continuing." : "");
      }
    })();
  });
  return { router, shutdown: async () => { stop(); await window?.browser.close(); } };
}
