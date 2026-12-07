import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { chromiumExecutable, launchBrowser } from "../server/browser-window.ts";
import { prepareInvitation, sendInvitation, type BrowserTab } from "../server/browser-invite.ts";

const executable = chromiumExecutable();
test("isolated Chromium runner sends only the exact profile invitation and stops on a warning", { skip: !executable }, async () => {
  const server = createServer((req, res) => {
    if (req.url === "/in/me/") { res.writeHead(302, { Location: "/in/operator" }).end(); return; }
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (req.url === "/in/blocked") { res.end("<main>Weekly invitation limit reached</main>"); return; }
    res.end(`<!doctype html><main><section><h1>Fixture profile</h1>
      <button onclick="this.hidden=true; document.querySelector('[role=dialog]').hidden=false">Connect</button>
      <button hidden id="pending">Pending</button></section>
      <button onclick="document.body.dataset.wrong='true'">Connect</button></main>
      <div role="dialog" hidden><button onclick="this.parentElement.hidden=true; document.getElementById('pending').hidden=false">Send without a note</button></div>`);
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = await mkdtemp(join(tmpdir(), "brektra-browser-fixture-"));
  const browser = launchBrowser(executable!, dir, true);
  try {
    let tab: BrowserTab | undefined;
    for (let i = 0; i < 12 && !tab; i++) {
      try { tab = await browser.tab(); } catch { await delay(250); }
    }
    assert.ok(tab);
    const fixture = {
      navigate: (url: string) => tab!.navigate(url.replace("https://www.linkedin.com", origin)),
      evaluate: tab.evaluate,
    };
    const profile = `${origin}/in/prospect`;
    const check = () => {};
    const prepared = await prepareInvitation(fixture, `${origin}/in/operator`, profile, check);
    assert.equal(prepared.pending, false);
    await assert.rejects(sendInvitation(fixture, `${origin}/in/wrong`, check), /expected control changed/);
    await sendInvitation(fixture, profile, check);
    assert.equal(await tab.evaluate("!document.getElementById('pending').hidden"), true);
    assert.equal(await tab.evaluate("!!document.body.dataset.wrong"), false);
    await assert.rejects(sendInvitation(fixture, profile, check), /expected control changed/);
    await assert.rejects(prepareInvitation(fixture, `${origin}/in/operator`, `${origin}/in/blocked`, check), /warning, or limit/);
  } finally {
    await browser.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
});
