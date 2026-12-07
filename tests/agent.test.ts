import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { agentApi } from "../server/agent.ts";
import { checkedUrl } from "../server/enrichment.ts";
import { Gmail } from "../server/gmail.ts";
import { demoState } from "../server/seed.ts";
import { Store } from "../server/store.ts";
import { TeamAuth } from "../server/team.ts";
import type { Sheets } from "../server/sheets.ts";
import type { State } from "../shared/types.ts";
import { validateState } from "../server/schema.ts";

test("agent enforces scope, fresh approvals, durable CRM commits and draft-only Gmail", async () => {
  const flags = ["BREKTRA_AGENT", "BREKTRA_AGENT_CRM", "BREKTRA_AGENT_GMAIL", "BREKTRA_AGENT_STOP"];
  const prior = flags.map(flag => process.env[flag]);
  for (const flag of flags) delete process.env[flag];
  const initial = demoState();
  initial.mailboxes[0].provider = "gmail";
  let remote = structuredClone(initial);
  let ambiguous = false;
  const sheets = {
    initialize: async () => structuredClone(remote),
    save: async (candidate: State) => {
      remote = structuredClone(candidate);
      if (ambiguous) { ambiguous = false; throw new Error("Test response lost after commit"); }
    },
  } as Sheets;
  const store = new Store(initial, sheets);
  const secretValues = new Map<string, unknown>([["gmail.config", { clientId: "test", clientSecret: "test" }]]);
  const secrets = {
    get: async <T>(key: string) => secretValues.get(key) as T | undefined,
    set: async (key: string, value: unknown) => { secretValues.set(key, value); },
  };
  let messageId = "", posts = 0, visible = false;
  const provider: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("oauth2.googleapis.com")) return Response.json({
      refresh_token: "draft-refresh", access_token: "draft-access", expires_in: 3600,
      scope: "https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.readonly",
    });
    if (url.endsWith("/profile")) return Response.json({ emailAddress: initial.mailboxes[0].email });
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer draft-access");
    if (url.endsWith("/drafts") && init?.method === "POST") {
      posts++;
      const raw = Buffer.from(JSON.parse(String(init.body)).message.raw, "base64url").toString();
      assert.match(raw, /To: hello@example\.com/);
      messageId = /^Message-ID: (.+)\r$/m.exec(raw)?.[1] || "";
      assert.ok(messageId);
      throw new Error("Simulated timeout after provider draft creation");
    }
    if (url.includes("/drafts?")) return Response.json({ drafts: visible ? [{ id: "draft-1" }] : [] });
    if (url.endsWith("/drafts/draft-1")) return Response.json({ message: { payload: { headers: [{ name: "Message-ID", value: messageId }] } } });
    throw new Error("Agent reached a prohibited Gmail endpoint");
  };
  const gmail = new Gmail(secrets, "http://127.0.0.1:4310", provider, true);
  const auth = new TeamAuth(store, secrets, false, false);
  let lookups = 0;
  const agent = agentApi(store, auth, gmail, async (_run, url) => {
    lookups++;
    return { url, observedAt: new Date().toISOString(), title: "Example Robotics", summary: "We build robots in Karachi.",
      emails: ["hello@example.com"], fit: "fit", score: 82, quote: "We build robots in Karachi." };
  });
  const app = express();
  app.use(express.json());
  app.use("/agent", agent.router);
  app.use((error: Error & { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
    res.status(error.status || 400).json({ error: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const call = async (path: string, status: number, body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:${address.port}/agent${path}`, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const value = await response.json();
    assert.equal(response.status, status, JSON.stringify(value));
    return value;
  };
  try {
    assert.deepEqual(validateState(Object.fromEntries(Object.entries(initial).filter(([key]) => key !== "agentRuns"))).agentRuns, []);
    assert.throws(() => checkedUrl("https://www.linkedin.com./in/test"));
    assert.throws(() => checkedUrl("https://lnkd.in/test"));
    await call("/runs", 403);
    for (const flag of flags.slice(0, 3)) process.env[flag] = "1";
    const id = randomUUID();
    const input = { id, brief: { campaignId: initial.campaigns[0].id, sectors: "Robotics", geography: "Karachi",
      companySize: "", exclusions: "", sources: ["https://example.com/"] } };
    const base = `/runs/${id}`;
    await call("/runs", 400, { ...input, brief: { ...input.brief, sources: ["https://linkedin.com/"] } });
    await call("/runs", 202, input);
    await call("/runs", 202, input);
    await agent.tick();
    assert.equal(lookups, 1);
    assert.equal((await call("/runs", 200))[0].status, "ready");

    const reviewed = await call(`${base}/proposal`, 200);
    const approval = { rows: [0], version: reviewed.version, seal: reviewed.seal, viewedAt: reviewed.viewedAt, operationId: randomUUID() };
    await call(`${base}/crm`, 400, { ...approval, viewedAt: new Date().toISOString().replace("Z", "0Z") });
    await store.change(state => { state.leads.push({ ...state.leads[0], id: "existing-suppressed", profileUrl: "",
      email: "hello@example.com", optedOut: true }); });
    await call(`${base}/crm`, 400, approval);
    await store.change(state => { state.leads = state.leads.filter(l => l.id !== "existing-suppressed"); });

    ambiguous = true;
    await call(`${base}/crm`, 400, approval);
    await call(`${base}/crm`, 400, approval);
    await store.recover();
    const committed = await call(`${base}/crm`, 200, approval);
    assert.equal(committed.crm.leadIds.length, 1);
    assert.equal(store.state.leads.filter(l => l.email === "hello@example.com").length, 1);
    const draft = { operationId: randomUUID(), mailbox: initial.mailboxes[0].email, recipient: "hello@example.com",
      subject: "Approved subject", body: "Approved text" };
    await call(`${base}/draft`, 400, draft);
    await store.change(state => { state.leads.find(l => l.id === committed.crm.leadIds[0])!.outreachApproval = "approved"; });
    await call(`${base}/draft`, 200, draft);
    assert.equal(posts, 0);
    const connection = await gmail.authorize("local-owner");
    await gmail.finish("code", connection.state, connection.state);
    assert.equal(await gmail.draftConnected("other-actor", draft.mailbox), false);
    assert.equal([...secretValues.keys()].some(key => key.startsWith("gmail.tokens.")), false);
    const saved = await call(`${base}/gmail`, 200, { operationId: draft.operationId });
    assert.equal(saved.draft.gmailStatus, "uncertain");
    await call(`${base}/gmail`, 400, { operationId: draft.operationId });
    visible = true;
    const reconciled = await call(`${base}/reconcile`, 200, {});
    assert.equal(reconciled.draft.gmailDraftId, "draft-1");
    assert.equal(posts, 1);
    await assert.rejects(() => gmail.send(initial.mailboxes[0], { ...draft, messageId } as never), /limited to Gmail drafts/);
    process.env.BREKTRA_AGENT_STOP = "1";
    await call("/runs", 403);
    assert.equal(store.state.agentRuns[0].draft?.gmailDraftId, "draft-1");
  } finally {
    server.close();
    await once(server, "close");
    flags.forEach((flag, index) => { if (prior[index] === undefined) delete process.env[flag]; else process.env[flag] = prior[index]; });
  }
});
