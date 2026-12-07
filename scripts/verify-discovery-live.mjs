import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromiumExecutable, launchBrowser } from "../server/browser-window.ts";

const portable = resolve(process.argv[2] || "release/BREKTRA-Windows-x64");
const model = process.env.BREKTRA_LIVE_MODEL || "qwen3:4b";
const ollama = "http://127.0.0.1:11434";
const modelResponse = await fetch(`${ollama}/api/tags`, { signal: AbortSignal.timeout(4000) });
assert.ok(modelResponse.ok && (await modelResponse.json()).models.some(item => item.name === model), `Start Ollama with ${model} installed.`);
const root = await mkdtemp(join(tmpdir(), "BREKTRA-Discovery-Live-"));
const probe = createServer().listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise(done => probe.close(done));
let server;
let browser;
try {
  await Promise.all(["server.mjs", "dist"].map(file => cp(join(portable, file), join(root, file), { recursive: true })));
  server = spawn(join(portable, "runtime/node.exe"), ["server.mjs", "--production"], {
    cwd: root, windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
    env: {
      PORT: String(port), STORAGE_MODE: "demo", BREKTRA_USE_ENV: "0", BREKTRA_AUTH: "1", BREKTRA_LAN: "0",
      BREKTRA_HOSTED: "0", OLLAMA_URL: ollama, OLLAMA_MODEL: model, SystemRoot: process.env.SystemRoot,
      BREKTRA_SECRET_KEY: randomBytes(32).toString("base64"),
    },
  });
  let errorOutput = "";
  server.stderr.on("data", chunk => { errorOutput += chunk.toString(); });
  const origin = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) break;
    try {
      const response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok && (await response.json()).pid === server.pid) { ready = true; break; }
    } catch { await delay(150); }
  }
  assert.ok(ready, errorOutput || "The isolated portable server did not start.");
  let cookie = "";
  const api = (path, method = "GET", data) => fetch(`${origin}/api${path}`, {
    method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(170000),
  });
  const login = { email: "discovery-check@example.invalid", password: randomUUID() };
  assert.equal((await api("/auth/register", "POST", { ...login, name: "Discovery Verification" })).status, 201);
  const session = await api("/auth/login", "POST", login);
  assert.equal(session.status, 200);
  cookie = session.headers.getSetCookie()[0].split(";")[0];
  const before = (await (await api("/workspace")).json()).state;
  const profile = await api("/icp-profiles", "POST", { name: "Foundation finance", icp: "Role: Treasurer" });
  assert.equal(profile.status, 201);
  const criteriaResponse = await api("/discovery/criteria", "POST", { profileId: (await profile.json()).id });
  assert.equal(criteriaResponse.status, 200);
  const criteria = await criteriaResponse.json();
  assert.match(criteria.role, /treasurer/i);
  const urls = ["https://www.python.org/psf/board/", "https://www.apache.org/foundation/leadership"];
  const result = await api("/discovery/search", "POST", {
    criteria: { role: criteria.role, sector: "", geography: "", companySize: "", buyingSignal: "", exclusions: "" },
    urls, useIndex: false, includeLinkedIn: false,
  });
  assert.equal(result.status, 200, await result.clone().text());
  const batch = await result.json();
  assert.equal(batch.sourcesRead, urls.length, JSON.stringify(batch.issues));
  const matches = batch.candidates.filter(candidate => candidate.fit === "match");
  for (const url of urls) {
    assert.ok(matches.some(candidate => candidate.title.toLowerCase() === "treasurer" &&
      candidate.evidence.some(source => source.url === url && source.excerpt.includes(candidate.name)) &&
      candidate.checks.some(check => check.criterion === "role" && check.status === "match" && check.quote === candidate.title)),
    `Current Treasurer evidence missing for ${url}`);
  }
  const after = (await (await api("/workspace")).json()).state;
  for (const key of ["leads", "sources", "jobs", "outreachActions"]) assert.deepEqual(after[key], before[key]);
  const executable = chromiumExecutable();
  let browserCheck = "Chromium unavailable";
  if (executable) {
    browser = launchBrowser(executable, join(root, "chrome"), true);
    async function until(label, check) {
      for (let attempt = 0; attempt < 80; attempt++) {
        try { const result = await check(); if (result) return result; } catch (error) { if (attempt === 79) throw error; }
        await delay(100);
      }
      throw new Error(`Browser check timed out: ${label}`);
    }
    const tab = await until("isolated Chromium startup", () => browser.tab());
    await tab.navigate(origin);
    const evaluate = (fn, ...args) => tab.evaluate(`(${fn.toString()})(...${JSON.stringify(args)})`);
    const fill = (selector, value) => until(selector, () => evaluate((selector, value) => {
      const field = document.querySelector(selector);
      if (!field) return false;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }, selector, value));
    const click = (scope, name) => until(name, () => evaluate((scope, name) => {
      const button = [...document.querySelectorAll(`${scope} button`)].find(item => item.textContent.trim() === name);
      if (!button || button.disabled) return false;
      button.click();
      return true;
    }, scope, name));
    await fill('input[autocomplete="username"]', login.email);
    await fill('input[autocomplete="current-password"]', login.password);
    await click(".access-fields", "Sign in");
    await click(".sidebar nav", "Leads");
    await click(".page-heading", "Lead Discovery");
    await until("discovery modal", () => evaluate(() => document.querySelector("[role=dialog] h2")?.textContent === "Lead Discovery"));
    await click("[role=dialog]", "Saved lists");
    await until("saved list picker", () => evaluate(() => !!document.querySelector('section[aria-label="Saved discovery lists"] select')));
    browserCheck = "Normal owner sign-in form, Leads navigation, discovery modal and saved lists";
  }
  console.log(JSON.stringify({ model, read: batch.sourcesRead, matched: matches.length,
    evidence: urls, changesToOutreachOrLeads: 0, browserCheck, validation: "Live public HTTPS pages and Ollama, isolated portable workspace" }, null, 2));
} finally {
  await browser?.close();
  if (server && server.exitCode === null) { server.kill(); await once(server, "exit"); }
  await rm(root, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}
