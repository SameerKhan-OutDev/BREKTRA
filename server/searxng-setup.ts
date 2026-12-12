import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { lstat, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { isAbsolute, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { Router } from "express";
import { z } from "zod";
import { checkSearxng } from "./prospect-search.ts";
import type { TeamAuth } from "./team.ts";

const exec = promisify(execFile);
export function findDocker(env = process.env, exists = existsSync) {
  const homes = [
    ...(env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, "Programs", "DockerDesktop")] : []),
    join(env.ProgramFiles || "C:/Program Files", "Docker", "Docker"),
  ];
  const bins = (env.PATH || "").split(";").map(p => p.trim().replace(/^"|"$/g, ""))
    .filter(p => isAbsolute(p) && !/^[\\/]{2}/.test(p));
  const cli = [...homes.map(home => join(home, "resources", "bin")), ...bins]
    .map(bin => join(bin, "docker.exe")).find(path => exists(path));
  const desktop = [...homes, ...bins.filter(bin => /resources[\\/]bin[\\/]?$/i.test(bin)).map(bin => resolve(bin, "../.."))]
    .map(home => join(home, "Docker Desktop.exe")).find(path => exists(path));
  return { cli, desktop };
}

export function dockerFailure(error: unknown) {
  const failure = error as { killed?: boolean; stderr?: string };
  const message = failure.stderr || String(error);
  if (failure.killed) return "timeout";
  if (/permission denied|access is denied|requires elevation|EACCES|EPERM/i.test(message)) return "denied";
  if (/virtualization|0x80370102|HCS_E_HYPERV_NOT_INSTALLED/i.test(message)) return "virtualization";
  if (/\bwsl2?\b|0x800701bc/i.test(message)) return "wsl";
  if (/cannot find the file|cannot connect|failed to connect|is the docker daemon running|connection refused|pipe is being closed/i.test(message)) return "stopped";
  return "unavailable";
}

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

export function dockerOutput(args: string[], result: { stdout: string; stderr: string }) {
  const output = result.stdout.trim();
  // Desktop can exit successfully with a blank engine type and an error on stderr.
  if (args[0] === "info" && !output) throw new Error(result.stderr || "No Docker engine type");
  return output;
}

const docker = async (args: string[], timeout = 6000) => {
  const { cli } = findDocker();
  if (!cli) throw new Error("Docker CLI missing");
  return dockerOutput(args, await exec(cli, ["--host", "npipe:////./pipe/docker_engine", ...args], { timeout, windowsHide: true, maxBuffer: 4194304 }));
};

async function pullImage(report: (message: string) => void) {
  const { cli } = findDocker();
  if (!cli) throw new Error("Docker CLI missing");
  const pull = exec(cli, ["--host", "npipe:////./pipe/docker_engine", "pull", image],
    { timeout: 900000, windowsHide: true, maxBuffer: 4194304 });
  const layers = new Set<string>();
  const complete = new Set<string>();
  for (const stream of [pull.child.stdout, pull.child.stderr]) {
    let pending = "";
    stream?.setEncoding("utf8").on("data", (chunk: string) => {
      const lines = (pending + chunk).split(/[\r\n]/);
      pending = lines.pop() || "";
      for (const line of lines) {
        const match = /^([a-f0-9]+): (Pulling fs layer|Already exists|Pull complete)/i.exec(line);
        if (!match) continue;
        layers.add(match[1]);
        if (match[2] !== "Pulling fs layer") complete.add(match[1]);
        report(`Downloading SearXNG · ${complete.size} of ${layers.size} detected layers ready`);
      }
    });
  }
  await pull;
}

const system32 = join(process.env.SystemRoot || "C:/Windows", "System32");
const wsl = join(system32, "wsl.exe");

export function wslIssue(output: string) {
  if (/subsystem for linux is not installed|wsl is not installed/i.test(output)) return "wsl-missing";
  const version = output.match(/WSL (?:version|version number)\s*:\s*(\d+)\.(\d+)\.(\d+)/i);
  if (version && (+version[1] < 2 || (+version[1] === 2 && (+version[2] < 1 || (+version[2] === 1 && +version[3] < 5))))) return "wsl-old";
}

async function checkWsl() {
  if (!existsSync(wsl)) return "wsl-unavailable";
  try {
    const result = await exec(wsl, ["--version"], { windowsHide: true, timeout: 5000, encoding: "utf16le" });
    return wslIssue(result.stdout);
  } catch (error) {
    const result = error as { stdout?: string; stderr?: string };
    return wslIssue([result.stdout, result.stderr].join(" "));
  }
}

async function dockerStatus() {
  if (process.platform !== "win32") return "unsupported";
  const { cli, desktop } = findDocker();
  if (!cli) return desktop ? "incomplete" : "missing";
  try {
    const os = await docker(["info", "--format", "{{.OSType}}"]);
    return os === "linux" ? "ready" : os === "windows" ? "windows-containers" : "unavailable";
  }
  catch (error) {
    const status = dockerFailure(error);
    if (["unavailable", "wsl"].includes(status)) return (await checkWsl()) || status;
    return status === "stopped" && !desktop ? "manual" : status;
  }
}

async function openDocker() {
  const { desktop: dockerDesktop } = findDocker();
  if (process.platform !== "win32" || !dockerDesktop) throw new Error("Install Docker Desktop before opening it.");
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

async function startSearxng(report: (message: string) => void) {
  if (await dockerStatus() !== "ready") throw new Error("Start Docker Desktop with Linux containers, then retry.");
  const directory = resolve(".runtime", "searxng");
  const identity = createHash("sha256").update(directory.toLowerCase()).digest("hex").slice(0, 16);
  const label = `com.brektra.searxng=${identity}`;
  const name = `brektra-search-${identity}`;
  let action = "list existing containers";
  try {
    report("Checking for an existing private container");
    const containers = await docker(["container", "ls", "--all", "--filter", `label=${label}`, "--format", "{{.Names}}"]);
    if (containers.split(/\r?\n/).includes(name)) {
      report("Reusing the existing SearXNG container");
      action = "restart SearXNG. Check the container logs in Docker Desktop";
      const running = await docker(["container", "inspect", "--format", "{{.State.Running}}", name]);
      if (running !== "true") await docker(["container", "start", name], 30000);
    } else {
      report("Preparing private search settings");
      action = "write settings. Check write access to .runtime/searxng";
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
      action = "check the local image cache";
      report("Checking for the SearXNG image");
      const cached = await docker(["image", "ls", "--quiet", "searxng/searxng:latest"]);
      if (!cached) {
        report("Downloading and unpacking SearXNG from Docker Hub");
        action = "download SearXNG. Check internet access, Docker Hub sign-in and disk space";
        await pullImage(report);
      }
      report("Starting the private SearXNG container");
      action = "create the container. Check Docker file sharing for this installation and available ports";
      await docker(["container", "run", "--detach", "--name", name, "--label", label,
        "--restart", "unless-stopped", "--publish", `127.0.0.1:${await localPort()}:8080`,
        "--volume", `${directory}:/etc/searxng`, image], 300000);
    }
    report("Waiting for SearXNG on this PC");
    action = "verify the local port. Check the container in Docker Desktop";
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
  } catch (error) {
    const detail = (error as { stderr?: string }).stderr || "";
    if (/no space left|disk full/i.test(detail)) throw new Error("Free disk space for Docker, then retry.");
    if (/toomanyrequests|rate limit/i.test(detail)) throw new Error("Docker Hub download limit reached. Sign in to Docker Desktop or wait before retrying.");
    if (/conflict.*container name/i.test(detail)) throw new Error("The container name is in use. Check for a conflicting container in Docker Desktop before retrying.");
    throw new Error("Could not " + action + ". Check Docker Desktop and retry.");
  }
  throw new Error("The SearXNG container started but did not answer. Give it a moment and retry.");
}

const address = z.object({ url: z.string().trim().min(1).max(250) }).strict();

export function searxngSetup(auth: TeamAuth, editable: boolean, connect: (url: string) => Promise<void>) {
  const router = Router();
  let stage = "";
  router.get("/docker/progress", (_req, res) => res.set("Cache-Control", "no-store").json({ stage }));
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
  let installing = false;
  router.post("/docker/wsl", async (req, res) => {
    const { issue } = z.object({ issue: z.enum(["wsl-missing", "wsl-old"]), confirmed: z.literal(true) }).strict().parse(req.body);
    if (process.platform !== "win32" || !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress || "") ||
      await dockerStatus() !== issue) throw new Error("Check Docker again on the Windows host before changing WSL.");
    if (installing) throw new Error("Windows setup is already running.");
    installing = true;
    try {
      const args = issue === "wsl-missing" ? "--install --no-distribution" : "--update";
      const command = "$ErrorActionPreference='Stop'; $p=Start-Process -FilePath \"$env:SystemRoot\\System32\\wsl.exe\" -ArgumentList '" +
        args + "' -Verb RunAs -Wait -PassThru; if ($p.ExitCode -notin 0,3010) { exit 1 }";
      await exec(join(system32, "WindowsPowerShell", "v1.0", "powershell.exe"),
        ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true, timeout: 1200000 });
      res.json({ ok: true });
    } catch {
      throw new Error("Windows setup was cancelled or failed. Run the displayed command in administrator PowerShell, then restart Windows.");
    } finally { installing = false; }
  });
  router.post("/docker/open", async (_req, res) => { await openDocker(); res.json({ ok: true }); });
  router.post("/docker/start", async (req, res) => {
    z.object({ confirmed: z.literal(true) }).strict().parse(req.body);
    if (starting) throw new Error("SearXNG setup is already running. Wait for Docker to finish and retry.");
    starting = true;
    try { res.json({ url: await startSearxng(message => { stage = message; }) }); }
    finally { stage = ""; starting = false; }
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
