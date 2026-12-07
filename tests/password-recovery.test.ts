import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import { Gmail } from "../server/gmail.ts";
import { passwordRecoveryApi } from "../server/password-recovery.ts";
import { demoState } from "../server/seed.ts";
import type { Sheets } from "../server/sheets.ts";
import { Store } from "../server/store.ts";
import { TeamAuth } from "../server/team.ts";
import type { Mailbox } from "../shared/outreach.ts";

test("recovery codes reset the password once, revoke sessions and stay out of shared Gmail sync", { timeout: 15_000 }, async () => {
  const values = new Map<string, unknown>();
  const secrets = {
    async get<T>(key: string) { return values.get(key) as T | undefined; },
    async set(key: string, value: unknown) { values.set(key, value); },
  };
  const store = new Store(demoState());
  const auth = new TeamAuth(store, secrets, false, true);
  const original = "Original test password", updated = "Updated test password";
  const ownerEmail = "owner@example.invalid", email = "teammate@example.invalid";
  await auth.bootstrap(ownerEmail, original);
  const owner = store.state.members[0];
  const invitation = await auth.invite(email, "Teammate", "viewer", owner.id);
  await auth.accept(invitation, original, "teammate");
  const member = store.state.members.find(m => m.email === email)!;
  const ownerSession = await auth.login(ownerEmail, original, "test");
  const oldSession = await auth.login(email, original, "test");
  const mailbox: Mailbox = { id: "recovery", email: "recovery@example.invalid", name: "Recovery", provider: "gmail",
    status: "connected", sendingEnabled: false, dailyBudget: 10, syncError: "" };
  store.sheets = {} as Sheets;
  store.state.mailboxes.push(mailbox);
  await secrets.set("gmail.tokens.recovery", { accessToken: "mock-token", expiresAt: Date.now() + 300_000 });
  let delivery: (raw: string) => void = () => {};
  let sends = 0;
  let recoveryMessage: object;
  const gmail = new Gmail(secrets, "http://127.0.0.1", async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path.endsWith("/messages/send")) {
      sends++;
      const raw = Buffer.from(JSON.parse(String(init?.body)).raw, "base64url").toString();
      const [headers, body] = raw.split("\r\n\r\n");
      recoveryMessage = {
        id: "recovery-message", threadId: "recovery-thread", internalDate: String(Date.now()), labelIds: ["SENT"],
        payload: { mimeType: "text/plain", body: { data: body }, headers: headers.split("\r\n").map(line => {
          const separator = line.indexOf(":");
          return { name: line.slice(0, separator), value: line.slice(separator + 1).trim() };
        }) },
      };
      delivery(raw);
      return Response.json({ id: "recovery-message" });
    }
    if (path.endsWith("/threads/recovery-thread")) return Response.json({ messages: [recoveryMessage] });
    throw new Error(`Unexpected Gmail request ${path}`);
  });
  let time = Date.now();
  const app = express();
  app.use(express.json());
  app.get("/status", (req, res) => res.json(auth.status(req)));
  app.use(passwordRecoveryApi(store, auth, secrets, gmail, () => time));
  app.use(((error, _req, res, _next) => res.status(error.status || 400).json({ error: error.message })) as express.ErrorRequestHandler);
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const request = async (path: string, method = "GET", body?: unknown, session = "") => {
      const result = await fetch(`http://127.0.0.1:${address.port}${path}`, { method,
        headers: { "Content-Type": "application/json", Cookie: `brektra_session=${session}` },
        body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: result.status, body: await result.json() };
    };
    const base = "/auth/password-recovery";
    const issue = `/team/members/${member.id}/recovery-code`;
    const reset = (code: string, password = updated) => request(`${base}/reset`, "POST", { code, password });
    assert.deepEqual((await request(base)).body, { emailAvailable: false });
    assert.equal((await request(issue, "POST", { password: original })).status, 401);
    assert.equal((await request(issue, "POST", { password: original }, oldSession)).status, 403);
    assert.equal((await request(issue, "POST", { password: "wrong" }, ownerSession)).status, 400);
    const adminCode = await request(issue, "POST", { password: original }, ownerSession);
    assert.equal(adminCode.status, 201);
    time += 15 * 60_000;
    assert.equal((await reset(adminCode.body.code)).status, 400);
    const replacement = await request(issue, "POST", { password: original }, ownerSession);
    assert.equal(replacement.status, 201);
    const concurrent = await Promise.all([reset(replacement.body.code), reset(replacement.body.code)]);
    assert.deepEqual(concurrent.map(result => result.status).sort(), [200, 400]);
    assert.equal((await request("/status", "GET", undefined, oldSession)).body.authenticated, false);
    await assert.rejects(auth.login(email, original, "test"), /incorrect/);
    assert.ok(await auth.login("teammate", updated, "test"));

    const configure = await request("/team/recovery-mailbox", "PUT", { mailboxId: mailbox.id }, ownerSession);
    assert.equal(configure.status, 200);
    assert.deepEqual((await request(base)).body, { emailAvailable: true });
    const unknown = await request(`${base}/request`, "POST", { email: "unknown@example.invalid" });
    const delivered = new Promise<string>(resolve => { delivery = resolve; });
    const known = await request(`${base}/request`, "POST", { email });
    assert.deepEqual(known, unknown);
    assert.deepEqual(known, { status: 202, body: { ok: true } });
    const raw = await delivered;
    assert.match(raw, /^To: teammate@example.invalid$/m);
    assert.equal(sends, 1);
    const body = Buffer.from(raw.split("\r\n\r\n")[1], "base64").toString();
    const code = body.match(/^[\w-]{32}$/m)?.[0];
    assert.ok(code);
    assert.deepEqual(await gmail.messages(mailbox, [], ["recovery-thread"]), []);
    assert.equal((await reset(code, original)).status, 200);
    assert.equal((await reset(code)).status, 400);
    assert.ok(await auth.login(email, original, "test"));
  } finally {
    server.close();
  }
});
