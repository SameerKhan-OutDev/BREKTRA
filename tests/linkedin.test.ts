import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import express from "express";
import { LinkedInAuth } from "../server/linkedin-auth.ts";
import { browserAutomation } from "../server/browser-automation.ts";
import { linkedInApi, linkedInCallback, checkLinkedInAccount } from "../server/linkedin-api.ts";
import { TeamAuth, passwordHash } from "../server/team.ts";
import { Store } from "../server/store.ts";
import { demoState } from "../server/seed.ts";
import { decodeRecord, encodeRecord, validateState } from "../server/schema.ts";
import { parseProspectCsv } from "../shared/csv-intake.ts";
import type { Secrets } from "../server/private-store.ts";
import type { Sheets } from "../server/sheets.ts";

class MemorySecrets implements Secrets {
  values = new Map<string, unknown>();
  async get<T>(key: string) { return structuredClone(this.values.get(key)) as T | undefined; }
  async set(key: string, value: unknown) { if (value === undefined) this.values.delete(key); else this.values.set(key, structuredClone(value)); }
}
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...keys.publicKey.export({ format: "jwk" }), kid: "test-key", use: "sig" };
function harness(secrets = new MemorySecrets(), origin = "http://127.0.0.1:4310") {
  let subject = "member-one", mode = "ok";
  const http = (async (url: string | URL | Request) => {
    const path = String(url);
    if (path.endsWith("/jwks")) return Response.json({ keys: [jwk] });
    if (path.endsWith("/userinfo")) return Response.json({ sub: mode === "profile-mismatch" ? "other" : subject, name: "Test Teammate" });
    assert.equal(path, "https://www.linkedin.com/oauth/v2/accessToken");
    const claims = { iss: mode === "issuer" ? "https://other.invalid" : mode === "legacy-issuer" ? "https://www.linkedin.com" : "https://www.linkedin.com/oauth", aud: mode === "audience" ? "wrong" : "client-test", sub: subject,
      nonce: mode === "nonce" ? "unsolicited" : undefined, iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000) + (mode === "expired" ? -60 : 600) };
    const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "test-key" })).toString("base64url"), body = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const content = `${header}.${body}`, signature = sign("RSA-SHA256", Buffer.from(content), keys.privateKey).toString("base64url");
    return Response.json({ access_token: "PRIVATE_TOKEN", expires_in: 3600, id_token: `${content}.${mode === "signature" ? "wrong" : signature}` });
  }) as typeof fetch;
  const provider = new LinkedInAuth(secrets, origin, http);
  return { secrets, provider, mode(value: string) { mode = value; }, subject(value: string) { subject = value; } };
}

test("LinkedIn validates signatures, issuer, audience, nonce, expiry and matching userinfo; one-time state never replays", async () => {
  const h = harness(); await h.provider.configure("client-test", "secret-test");
  for (const mode of ["issuer", "nonce", "audience", "expired", "signature", "profile-mismatch", "legacy-issuer", "ok"]) {
    h.mode(mode); const flow = await h.provider.authorize({ actorId: "actor", grant: "grant", epoch: 0 });
    assert.equal(new URL(flow.url).searchParams.get("scope"), "openid profile");
    assert.equal(new URL(flow.url).searchParams.has("nonce"), false);
    if (mode === "ok" || mode === "legacy-issuer") assert.equal((await h.provider.finish("code", flow.state, flow.state)).name, "Test Teammate");
    else await assert.rejects(h.provider.finish("code", flow.state, flow.state));
    await assert.rejects(h.provider.finish("code", flow.state, flow.state), /expired/);
  }
  const flow = await h.provider.authorize({ actorId: "actor", grant: "grant", epoch: 0 });
  await assert.rejects(h.provider.finish("code", flow.state, "wrong-cookie"), /expired/);
  const canceled = await h.provider.authorize({ actorId: "actor", grant: "grant", epoch: 0 });
  await assert.rejects(h.provider.finish("", canceled.state, canceled.state), /canceled/);
  const stale = await h.provider.authorize({ actorId: "actor", grant: "grant", epoch: 0 });
  await h.provider.configure("client-test", "replacement-secret");
  await assert.rejects(h.provider.finish("code", stale.state, stale.state), /expired/);
});

async function fixture() {
  const app = express();
  const server = app.listen(0, "127.0.0.1"); await new Promise<void>((r) => server.once("listening", r));
  const origin = `http://127.0.0.1:${(server.address() as any).port}`;
  const h = harness(undefined, origin), state = demoState(); state.accounts[0].status = "not_connected";
  const store = new Store(state, { save: async (s) => { validateState(s); } } as Sheets);
  const auth = new TeamAuth(store, h.secrets, false, true);
  await auth.bootstrap("owner@test.invalid", "test-password-123");
  for (const [id, role] of [["operator", "operator"], ["other", "operator"], ["viewer", "viewer"]] as const) {
    await store.change((s) => { s.members.push({ id, name: id, email: `${id}@test.invalid`, role, status: "active", createdAt: new Date().toISOString() }); });
    await h.secrets.set(`team.password.${id}`, await passwordHash("test-password-123"));
  }
  await h.provider.configure("client-test", "secret-test");
  app.use(express.json());
  app.get("/api/linkedin/callback", (req, res) => linkedInCallback(store, h.provider, auth, req, res));
  app.use("/api", (req, _res, next) => { try { auth.require(req); next(); } catch(e) { next(e); } });
  app.use("/api", linkedInApi(store, h.provider, auth));
  app.use("/api", browserAutomation(store, auth, h.secrets).router);
  app.use((e: any, _req: any, res: any, _next: any) => res.status(e.status || 400).json({ error: e.message }));
  const base = `${origin}/api`;
  const tokens: Record<string, string> = {};
  for (const who of ["owner", "operator", "other", "viewer"]) tokens[who] = await auth.login(`${who}@test.invalid`, "test-password-123", "test");
  const request = (path: string, who = "operator", body?: object, method = body ? "POST" : "GET") => fetch(base + path, { method, headers: { "Content-Type": "application/json", Cookie: `brektra_session=${tokens[who]}` }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const begin = async (who = "operator", accountId?: string) => {
    const response = await request("/linkedin/connect", who, accountId ? { accountId } : {}); assert.equal(response.status, 200);
    const data = await response.json();
    return { state: new URL(data.url).searchParams.get("state")!, cookie: response.headers.get("set-cookie")!.split(";")[0] };
  };
  const finish = (flow: {state:string; cookie:string}) => fetch(`${base}/linkedin/callback?code=code&state=${flow.state}`, { headers: { Cookie: flow.cookie }, redirect: "manual" });
  return { ...h, store, auth, tokens, request, begin, finish, close: () => new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections(); }) };
}

test("browser sources expose eligible draft campaigns and owner-bound browser profiles", async () => {
  const f = await fixture();
  try {
    const flow = await f.begin("owner", f.store.state.accounts[0].id);
    assert.match((await f.finish(flow)).headers.get("location")!, /linkedin=connected/);
    const accountId = f.store.state.accounts[0].id;
    await f.store.change(state => {
      const campaign = state.campaigns[0];
      Object.assign(campaign, { status: "draft", mode: "requests", startHour: 0, endHour: 24 });
      state.jobs = [];
      for (const lead of state.leads.filter(lead => lead.accountId === accountId && lead.relationship === "not_connected"))
        lead.outreachApproval = "approved";
      state.campaigns.push(
        { ...campaign, id: "browser-profile", browserOnly: true },
        { ...campaign, id: "pitch-only", mode: "pitching" },
        { ...campaign, id: "future-start", scheduleMode: "continuous", startsAt: "2099-01-01T00:00:00Z" },
      );
    });
    const response = await f.request("/browser-automation", "owner", {
      mode: "approve", warnings: true, acknowledged: true, accountId, accountUrl: "https://www.linkedin.com/in/fixture-owner",
    }, "PUT");
    assert.equal(response.status, 200);
    const { sources } = await (await f.request("/browser-automation", "owner")).json();
    const draft = sources[f.store.state.campaigns[0].id];
    assert.ok(draft.eligibleCount > 0);
    assert.equal(draft.reason, "");
    assert.deepEqual(sources["browser-profile"], draft);
    assert.match(sources["pitch-only"].reason, /pitching only/);
    assert.match(sources["future-start"].reason, /outside/);
    const other = await (await f.request("/browser-automation", "other")).json();
    assert.equal(other.sources["browser-profile"], undefined);
    assert.equal((await f.request("/browser-automation", "viewer")).status, 403);
  } finally { await f.close(); }
});

test("prospect import creates reviewable leads outside existing campaigns and skips duplicates and opt-outs", async () => {
  const f = await fixture();
  try {
    const campaign = f.store.state.campaigns[0];
    const prospect = { name: "Prospect", title: "Logistics director", company: "Example", notes: "Matches target role",
      profileUrl: "https://linkedin.com/in/example-prospect/?trk=test" };
    const path = "/linkedin/prospects/import";
    const body = { campaignId: campaign.id, prospects: [prospect, prospect] };
    assert.equal((await f.request(path, "viewer", body)).status, 403);
    assert.equal((await f.request(path, "operator", { ...body, prospects: [{ ...prospect, profileUrl: "https://example.com/in/fake" }] })).status, 400);
    const response = await f.request(path, "operator", body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { imported: 1, skipped: 1 });
    const lead = f.store.state.leads.find((item) => item.profileUrl === "https://www.linkedin.com/in/example-prospect")!;
    assert.equal(lead.outreachApproval, "pending");
    assert.equal(lead.relationship, "unknown");
    assert.equal(lead.accountId, campaign.accountId);
    assert.notEqual(lead.sourceId, campaign.sourceId);
    assert.equal(f.store.state.sources.find((item) => item.id === lead.sourceId)?.count, 1);
    await f.store.change((state) => {
      const saved = state.leads.find((item) => item.id === lead.id)!;
      saved.optedOut = true;
      saved.profileUrl += "/";
      const account = { ...state.accounts[0], id: "another-account" };
      state.accounts.push(account);
      state.campaigns.push({ ...campaign, id: "another-campaign", accountId: account.id });
    });
    const retry = await f.request(path, "operator", { campaignId: "another-campaign", prospects: [prospect] });
    assert.deepEqual(await retry.json(), { imported: 0, skipped: 1 });
  } finally { await f.close(); }
});

test("reviewed public prospect imports accept sourced email without a LinkedIn connection", async () => {
  const f = await fixture();
  try {
    const campaign = f.store.state.campaigns[0];
    const prospect = { name: "Public Prospect", title: "Founder", company: "Example", notes: "https://example.com/team",
      profileUrl: "", email: "Founder@example.com" };
    const path = "/prospects/import";
    const body = { campaignId: campaign.id, prospects: [prospect, prospect] };
    assert.equal((await f.request(path, "viewer", body)).status, 403);
    assert.equal((await f.request(path, "operator", { ...body, prospects: [{ ...prospect, email: "" }] })).status, 400);
    const response = await f.request(path, "operator", body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { imported: 1, skipped: 1 });
    const lead = f.store.state.leads.find(item => item.email === "founder@example.com")!;
    assert.equal(lead.profileUrl, "");
    assert.equal(lead.outreachApproval, "pending");
    assert.equal(f.store.state.sources.find(source => source.id === lead.sourceId)?.tab, "Public prospect search");
  } finally { await f.close(); }
});

test("CSV parsing handles BOM, quotes, multiline fields, empty cells and record limits", () => {
  assert.deepEqual(parseProspectCsv('\uFEFFName,Notes,Email\r\n"Example, Person","He said ""yes""\r\nEvidence",\r\n\r\nSecond,,second@example.test').records, [
    { row: 2, cells: ["Example, Person", 'He said "yes"\r\nEvidence', ""] },
    { row: 4, cells: ["Second", "", "second@example.test"] },
  ]);
  assert.deepEqual(parseProspectCsv("Name,Email\nTrailing,").records[0].cells, ["Trailing", ""]);
  assert.throws(() => parseProspectCsv('Name,Email\n"Unclosed'), /quoting/);
  assert.throws(() => parseProspectCsv("Name,Email\n" + "Example,example@example.test\n".repeat(26)), /25 prospect/);
  assert.throws(() => parseProspectCsv("Name,Notes\nExample," + "é".repeat(17_000)), /32 KB/);
});

test("CSV intake previews and rechecks identities, selection and ownership before a replay-safe commit", async () => {
  const f = await fixture();
  try {
    const campaign = f.store.state.campaigns[0];
    const path = "/prospects/csv";
    const body = {
      campaignId: campaign.id, filename: "Logistics.csv", mapping: { name: 0, profileUrl: 1, email: 2, notes: 3 },
      csv: [
        "Name,Profile,Email,Evidence",
        "First,https://pk.linkedin.com/in/first,First@example.test,https://example.test/team",
        "Repeated,,first@example.test,",
        "Conflict A,https://linkedin.com/in/shared,one@example.test,",
        "Conflict B,https://linkedin.com/in/shared,two@example.test,",
        "Bad,,invalid,",
        "Late Opt Out,,optout@example.test,",
        "Short,",
        "Unselected,,unselected@example.test,",
        "Alias email,,alias@example.test,",
        "Alias profile,https://linkedin.com/in/alias,,",
        "Alias both,https://linkedin.com/in/alias,alias@example.test,",
      ].join("\n"),
    };
    assert.equal((await f.request(path, "viewer", body)).status, 403);
    assert.equal((await f.request(path, "operator", { ...body, mapping: { name: 0, email: 0 } })).status, 400);
    const before = structuredClone(f.store.state);
    const previewResponse = await f.request(path, "operator", body);
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.deepEqual(preview.rows.map((row: {status: string}) => row.status), [
      "ready", "duplicate", "conflict", "conflict", "invalid", "ready", "invalid", "ready", "duplicate", "duplicate", "ready",
    ]);
    assert.equal(preview.rows[0].fields.profileUrl, "https://www.linkedin.com/in/first");
    assert.deepEqual(f.store.state, before);
    const commit = { ...body, selected: [2, 7, 12], accountId: preview.accountId };
    assert.equal((await f.request(path, "operator", { ...commit, selected: [100] })).status, 400);
    assert.equal((await f.request(path, "operator", { ...commit, accountId: "stale-account" })).status, 400);
    await f.store.change(state => {
      const optedOut = state.leads.find(lead => lead.accountId === campaign.accountId)!;
      optedOut.optedOut = true;
      optedOut.email = "optout@example.test";
    });
    const saved = await Promise.all([f.request(path, "operator", commit), f.request(path, "operator", commit)]);
    assert.ok(saved.every(response => response.status === 200));
    const counts = await Promise.all(saved.map(response => response.json()));
    assert.deepEqual(counts.sort((a, b) => b.imported - a.imported), [
      { imported: 2, duplicate: 0, excluded: 1, conflict: 0, invalid: 0 },
      { imported: 0, duplicate: 2, excluded: 1, conflict: 0, invalid: 0 },
    ]);
    const source = f.store.state.sources.find(item => item.name === "CSV · Logistics.csv")!;
    assert.equal(source.count, 2);
    assert.equal(source.spreadsheetId, "");
    const lead = f.store.state.leads.find(item => item.email === "first@example.test")!;
    assert.equal(lead.outreachApproval, "pending");
    assert.equal(lead.sourceId, source.id);
    assert.equal(lead.notes, "https://example.test/team");
    assert.equal(lead.csvIntake?.row, 2);
    assert.deepEqual(decodeRecord(encodeRecord(lead), lead.id, "Leads", 2), lead);
    assert.ok(!f.store.state.leads.some(item => item.email === "unselected@example.test"));
    await f.store.change(state => {
      state.accounts.find(item => item.id === campaign.accountId)!.linkedin = {
        ownerId: "other", subject: "a".repeat(64), connectionId: "other-connection", status: "connected",
        connectedAt: new Date().toISOString(), checkedAt: new Date().toISOString(), expiresAt: new Date().toISOString(),
      };
    });
    assert.equal((await f.request(path, "operator", body)).status, 400);
    f.store.syncError = "Sheets unavailable";
    assert.equal((await f.request(path, "other", body)).status, 400);
  } finally { await f.close(); }
});

test("LinkedIn routes isolate owners, preserve account references and never grant outreach; disconnect forgets token and pauses", async () => {
  const f = await fixture();
  try {
    assert.equal((await f.request("/linkedin/connect", "viewer", {})).status, 403);
    assert.equal((await f.request("/linkedin/config", "operator", { clientId: "client-test", clientSecret: "secret-test" }, "PUT")).status, 403);
    assert.equal((await f.request("/linkedin/config")).status, 200);
    const flow = await f.begin(); assert.match((await f.finish(flow)).headers.get("location")!, /linkedin=connected/);
    const account = f.store.state.accounts.find((a) => a.linkedin)!; assert.equal(account.linkedin!.ownerId, "operator");
    assert.equal(account.status, "not_connected"); assert.ok(!JSON.stringify(f.store.state).includes("PRIVATE_TOKEN"));
    assert.match((await f.finish(flow)).headers.get("location")!, /linkedin=failed/);
    const duplicate = await f.begin("other"); assert.match((await f.finish(duplicate)).headers.get("location")!, /linkedin=failed/);
    assert.equal((await f.request(`/linkedin/accounts/${account.id}/disconnect`, "other", {})).status, 400);
    const oldConnection = account.linkedin!.connectionId;
    f.subject("wrong-account"); const wrong = await f.begin("operator", account.id); assert.match((await f.finish(wrong)).headers.get("location")!, /linkedin=failed/);
    assert.equal(f.store.state.accounts.find((a) => a.id === account.id)!.linkedin!.connectionId, oldConnection);
    f.subject("member-one"); const reconnect = await f.begin("operator", account.id); assert.match((await f.finish(reconnect)).headers.get("location")!, /linkedin=connected/);
    assert.equal(await f.secrets.get(`linkedin.tokens.${oldConnection}`), undefined);
    assert.equal((await f.request(`/linkedin/accounts/${account.id}/check`, "operator", {})).status, 200);
    const active = f.store.state.accounts.find((a) => a.id === account.id)!;
    await f.request(`/linkedin/accounts/${account.id}/disconnect`, "operator", {});
    assert.equal(f.store.state.accounts.find((a) => a.id === account.id)!.linkedin!.status, "disconnected");
    assert.equal(await f.secrets.get(`linkedin.tokens.${active.linkedin!.connectionId}`), undefined);
    assert.equal(f.store.state.accounts.filter((a) => a.linkedin).length, 1);
  } finally { await f.close(); }
});

test("LinkedIn callbacks reject workspace/session/membership changes, storage failure and demo connection", async () => {
  const f = await fixture();
  try {
    let flow = await f.begin(); f.store.workspaceEpoch++; assert.match((await f.finish(flow)).headers.get("location")!, /failed/);
    flow = await f.begin(); f.store.state.members.find((m) => m.id === "operator")!.status = "disabled"; assert.match((await f.finish(flow)).headers.get("location")!, /failed/);
    f.store.state.members.find((m) => m.id === "operator")!.status = "active";
    flow = await f.begin(); await f.auth.changePassword("operator", "test-password-123", "replacement-password"); assert.match((await f.finish(flow)).headers.get("location")!, /failed/);
    flow = await f.begin("owner"); f.store.syncError = "save unavailable"; assert.match((await f.finish(flow)).headers.get("location")!, /failed/); f.store.syncError = "";
    assert.equal(f.store.state.accounts.filter((a) => a.linkedin).length, 0);
    assert.equal([...f.secrets.values.keys()].filter((k) => k.startsWith("linkedin.tokens")).length, 0);
    f.store.sheets = undefined; assert.equal((await f.request("/linkedin/connect", "owner", {})).status, 400);
  } finally { await f.close(); }
});

test("manual LinkedIn handoff requires current approval, lead eligibility and account owner; never changes send state", async () => {
  const f = await fixture();
  try {
    const flow = await f.begin("owner", f.store.state.accounts[0].id); await f.finish(flow);
    const draft = f.store.state.drafts[0], lead = f.store.state.leads.find((l) => l.id === draft.leadId)!;
    draft.status = "approved"; lead.outreachApproval = "approved";
    const input = { kind: "draft", recordId: draft.id, revision: draft.revision || 1 };
    const before = JSON.stringify(f.store.state);
    const response = await f.request("/linkedin/handoff", "owner", input); assert.equal(response.status, 200); assert.equal((await response.json()).text, draft.text);
    assert.equal(JSON.stringify(f.store.state), before);
    assert.equal((await f.request("/linkedin/handoff", "other", input)).status, 400);
    assert.equal((await f.request("/linkedin/handoff", "owner", { ...input, revision: 999 })).status, 400);
    lead.optedOut = true; assert.equal((await f.request("/linkedin/handoff", "owner", input)).status, 400);
    lead.optedOut = false; lead.repliedAt = new Date().toISOString(); assert.equal((await f.request("/linkedin/handoff", "owner", input)).status, 400);
  } finally { await f.close(); }
});

test("expired or missing LinkedIn credentials pause campaigns after restart without retrying outreach", async () => {
  const f = await fixture();
  try {
    const flow = await f.begin("owner", f.store.state.accounts[0].id); await f.finish(flow);
    const account = f.store.state.accounts[0];
    // A fresh provider retains encrypted-infrastructure references, not pending flows.
    const restarted = harness(f.secrets).provider;
    f.store.state.campaigns[0].status = "running";
    await f.secrets.set(`linkedin.tokens.${account.linkedin!.connectionId}`, { accessToken: "PRIVATE_TOKEN", expiresAt: new Date(0).toISOString() });
    assert.equal(await checkLinkedInAccount(f.store, restarted, account.id), false);
    assert.equal(f.store.state.accounts[0].linkedin!.status, "needs_login");
    assert.equal(f.store.state.campaigns[0].status, "paused");
    const activities = f.store.state.activity.length;
    assert.equal(await checkLinkedInAccount(f.store, restarted, account.id), false);
    assert.equal(f.store.state.activity.length, activities);
    assert.equal(f.store.state.jobs.filter((j) => j.status === "completed" && j.kind !== "draft").length, 0);
  } finally { await f.close(); }
});

test("failed LinkedIn account persistence removes new tokens and leaves existing account references unchanged", async () => {
  const f = await fixture();
  try {
    const flow = await f.begin("owner", f.store.state.accounts[0].id), before = JSON.stringify(f.store.state);
    f.store.sheets!.save = async () => { throw new Error("Sheets unavailable"); };
    assert.match((await f.finish(flow)).headers.get("location")!, /failed/);
    assert.equal(JSON.stringify(f.store.state), before);
    assert.equal([...f.secrets.values.keys()].filter((k) => k.startsWith("linkedin.tokens")).length, 0);
    assert.ok(f.store.syncError);
  } finally { await f.close(); }
});
