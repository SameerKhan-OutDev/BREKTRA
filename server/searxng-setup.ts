import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { Router } from "express";
import { z } from "zod";
import { checkSearxng } from "./prospect-search.ts";
import type { TeamAuth } from "./team.ts";

const exec = promisify(execFile);
const dockerHome = join(process.env.ProgramFiles || "C:/Program Files", "Docker", "Docker");
const dockerCli = join(dockerHome, "resources", "bin", "docker.exe");
const dockerDesktop = join(dockerHome, "Docker Desktop.exe");
const image = "docker.io/searxng/searxng:latest";

function privateBaseUrl(value: string) {
  if (!URL.canParse(value)) throw new Error("Enter a complete SearXNG address, such as http://127.0.0.1:8080.");
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
    !/^\/(?:search\/?|)$/.test(url.pathname)) {
    throw new Error("Use the base address of your SearXNG instance.");
  }
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  if (!/^(?:127\.0\.0\.1|\[::1\]|10\.(?:\d+\.){2}\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(url.hostname)) {
    throw new Error("Enter a loopback or private LAN IP address for a SearXNG instance you control.");
  }
  return url.origin;
}

const docker = async (args: string[], timeout = 6000) =>
  (await exec(dockerCli, ["--host", "npipe:////./pipe/docker_engine", ...args], { timeout, windowsHide: true, maxBuffer: 65536 })).stdout.trim();

async function dockerStatus() {
  if (process.platform !== "win32") return "unsupported";
  if (!existsSync(dockerCli)) return "missing";
  try { return await docker(["info", "--format", "{{.OSType}}"]) === "linux" ? "ready" : "windows-containers"; }
  catch { return "stopped"; }
}

async function openDocker() {
  if (process.platform !== "win32" || !existsSync(dockerDesktop)) throw new Error("Install Docker Desktop before opening it.");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(dockerDesktop, [], { detached: true, stdio: "ignore", windowsHide: true });
    child.once("error", () => reject(new Error("Docker Desktop could not open. Launch it from the Start menu.")));
    child.once("spawn", () => { child.unref(); resolve(); });
  });
}

function localPort() {
  return new Promise<number>((resolve, reject) => {
    const socket = createServer();
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const binding = socket.address();
      const port = typeof binding === "object" ? binding?.port : undefined;
      socket.close(error => error || !port ? reject(error || new Error("No local port available")) : resolve(port));
    });
  });
}

async function startSearxng() {
  if (await dockerStatus() !== "ready") throw new Error("Start Docker Desktop with Linux containers, then retry.");
  const directory = resolve(".runtime", "searxng");
  const identity = createHash("sha256").update(directory.toLowerCase()).digest("hex").slice(0, 16);
  const label = `com.brektra.searxng=${identity}`;
  const name = `brektra-search-${identity}`;
  try {
    const containers = await docker(["container", "ls", "--all", "--filter", `label=${label}`, "--format", "{{.Names}}"]);
    if (containers.split(/\r?\n/).includes(name)) {
      const running = await docker(["container", "inspect", "--format", "{{.State.Running}}", name]);
      if (running !== "true") await docker(["container", "start", name], 30000);
    } else {
      await mkdir(directory, { recursive: true });
      if (!(await lstat(directory)).isDirectory()) throw new Error("Unsupported configuration directory");
      const settings = join(directory, "settings.yml");
      try {
        await writeFile(settings, `use_default_settings: true\nsearch:\n  formats: [html, json]\nserver:\n  secret_key: "${randomBytes(32).toString("hex")}"\n  limiter: false\n`, {
          flag: "wx", mode: 0o600,
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !(await lstat(settings)).isFile()) throw error;
      }
      await docker(["container", "run", "--detach", "--name", name, "--label", label,
        "--restart", "unless-stopped", "--publish", `127.0.0.1:${await localPort()}:8080`,
        "--volume", `${directory}:/etc/searxng`, image], 300000);
    }
    const binding = await docker(["container", "port", name, "8080/tcp"]);
    const port = /^127\.0\.0\.1:(\d+)$/.exec(binding)?.[1];
    if (!port) throw new Error("Missing loopback binding");
    const url = `http://127.0.0.1:${port}`;
    for (let attempt = 0; attempt < 25; attempt++) {
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(1000) }).catch(() => undefined);
      await response?.body?.cancel();
      if (response?.ok) return url;
      await delay(500);
    }
  } catch {
    throw new Error("Docker could not prepare the private SearXNG container. Check Docker Desktop, then retry. BREKTRA reuses the container if it already started.");
  }
  throw new Error("The SearXNG container started but did not answer. Give it a moment and retry.");
}

const address = z.object({ url: z.string().trim().min(1).max(250) }).strict();

export function searxngSetup(auth: TeamAuth, editable: boolean, connect: (url: string) => Promise<void>) {
  const router = Router();
  let starting = false;
  let checking = false;
  let checked: { actor: string; url: string; expires: number } | undefined;
  router.get("/options", async (_req, res) => res.json({
    editable, docker: editable ? await dockerStatus() : "unsupported",
  }));
  router.use((_req, _res, next) => {
    if (!editable) return next(Object.assign(new Error("The launch environment controls this search connection."), { status: 403 }));
    next();
  });
  router.post("/docker/open", async (_req, res) => { await openDocker(); res.json({ ok: true }); });
  router.post("/docker/start", async (req, res) => {
    z.object({ confirmed: z.literal(true) }).strict().parse(req.body);
    if (starting) throw new Error("SearXNG setup is already running. Wait for Docker to finish and retry.");
    starting = true;
    try { res.json({ url: await startSearxng() }); }
    finally { starting = false; }
  });
  router.post("/check", async (req, res) => {
    const url = privateBaseUrl(address.parse(req.body).url);
    if (checking) throw new Error("A search connection check is already running.");
    checking = true;
    checked = undefined;
    try {
      const results = await checkSearxng(url);
      checked = { actor: auth.require(req, "manage").id, url, expires: Date.now() + 300000 };
      res.json({ url, results });
    } finally { checking = false; }
  });
  router.post("/connect", async (req, res) => {
    const url = privateBaseUrl(address.parse(req.body).url);
    if (checked?.url !== url || checked.actor !== auth.require(req, "manage").id || checked.expires < Date.now()) {
      throw new Error("Test this SearXNG connection again before enabling it.");
    }
    checked = undefined;
    await connect(url);
    res.json({ ok: true });
  });
  return router;
}
