import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";

export function chromiumExecutable() {
  if (process.platform !== "win32") return undefined;
  const locations = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA];
  return ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe"]
    .flatMap(path => locations.filter((dir): dir is string => !!dir).map(dir => join(dir, path)))
    .find(path => existsSync(path));
}

interface Reply {
  id?: number;
  result?: unknown;
  error?: unknown;
}
const landing = "data:text/html," + encodeURIComponent(`<!doctype html><title>BREKTRA Browser</title>
<meta charset="utf-8"><body style="color:#cff8e4;background:#101b19;font:18px system-ui;padding:3rem">
<h1>BREKTRA Browser</h1><p>Opening your isolated LinkedIn session…</p>`);

// Chrome's private, inherited debugging pipes. No listening debugging port.
export function launchBrowser(executable: string, directory: string, headless = false) {
  const child = spawn(executable, [
    `--user-data-dir=${directory}`, "--remote-debugging-pipe", "--no-first-run",
    "--no-default-browser-check", "--disable-sync", ...(headless ? ["--headless=new"] : []), `--app=${landing}`,
  ], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  let nextId = 0;
  let buffer = Buffer.alloc(0);
  let closed = false;
  const pending = new Map<number, (response?: Reply) => void>();
  const finish = () => {
    closed = true;
    for (const done of pending.values()) done();
  };
  child.once("error", finish);
  child.once("exit", finish);
  const send = child.stdio[3] as Writable;
  const receive = child.stdio[4] as Readable;
  send.on("error", finish);
  receive.on("error", finish);
  receive.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    if (buffer.length > 4 * 1024 * 1024) { child.kill(); finish(); return; }
    let end: number;
    while ((end = buffer.indexOf(0)) !== -1) {
      const message = buffer.subarray(0, end).toString("utf8");
      buffer = buffer.subarray(end + 1);
      try {
        const reply = JSON.parse(message) as Reply;
        if (reply.id) pending.get(reply.id)?.(reply);
      } catch { child.kill(); finish(); return; }
    }
  });
  function command<T>(method: string, params = {}, sessionId?: string): Promise<T> {
    return new Promise((resolve, reject) => {
      if (closed) { reject(new Error("The dedicated browser closed.")); return; }
      const id = ++nextId;
      const timer = setTimeout(() => pending.get(id)?.(), 8000);
      pending.set(id, reply => {
        clearTimeout(timer);
        pending.delete(id);
        if (!reply || reply.error) reject(new Error("The dedicated browser did not complete the operation."));
        else resolve(reply.result as T);
      });
      send.write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
  }
  return {
    get closed() { return closed; },
    close: async () => {
      if (!closed) await command("Browser.close").catch(() => child.kill());
    },
    async tab() {
      const { targetInfos } = await command<{ targetInfos: { targetId: string; type: string; url: string }[] }>("Target.getTargets");
      const targetId = targetInfos.find(target => target.type === "page" && target.url === landing)?.targetId;
      if (!targetId) throw new Error("The dedicated browser did not open a page.");
      const { sessionId } = await command<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
      return {
        async navigate(url: string) {
          const result = await command<{ errorText?: string }>("Page.navigate", { url }, sessionId);
          if (result.errorText) throw new Error("The dedicated browser could not open the page.");
        },
        async evaluate<T>(expression: string) {
          const result = await command<{ exceptionDetails?: unknown; result: { value: T } }>("Runtime.evaluate",
            { expression, returnByValue: true }, sessionId);
          if (result.exceptionDetails) throw new Error("The browser page changed during the operation.");
          return result.result.value;
        },
      };
    },
  };
}
