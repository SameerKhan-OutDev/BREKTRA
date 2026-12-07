import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { parse } from "dotenv";
import { searchProvider } from "./search-provider.ts";

// Capture launch overrides before index.ts loads dotenv/config.
const agentKey = "BREKTRA_AGENT";
const searchFlag = "BREKTRA_PUBLIC_SEARCH";
const searxngKey = "BREKTRA_SEARXNG_URL";
const providerKeys = ["BREKTRA_SEARXNG_URL", "BREKTRA_BRAVE_SEARCH_KEY"] as const;
const agentOverride = process.env[agentKey] !== undefined;
const searchOverride = process.env[searchFlag] !== undefined;
const providerOverrides = Object.fromEntries(providerKeys.filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
const customEnv = ["DOTENV_CONFIG_PATH", "DOTENV_CONFIG_ENCODING", "DOTENV_CONFIG_DOTENV_KEY", "DOTENV_KEY"].some(name => !!process.env[name]) ||
  process.argv.some(arg => /^dotenv_config_(path|encoding|dotenv_key)=/.test(arg));

export const publicSearchConfigured = () => process.env[searchFlag] !== "0" && !!searchProvider();

function updateEnv(source: string, key: typeof agentKey | typeof searchFlag | typeof searxngKey, value: string) {
  const before = parse(source);
  if (before[key] === value) return source;
  const assignment = /^(\uFEFF?[^\S\r\n]*(?:export[^\S\r\n]+)?FLAG(?:[^\S\r\n]*=[^\S\r\n]*|:[^\S\r\n]+))(?:"(?:\\"|[^"\r\n])*"|'(?:\\'|[^'\r\n])*'|`(?:\\`|[^`\r\n])*`|[^#\r\n]*?)([^\S\r\n]*(?:#[^\r\n]*)?)$/gm;
  const pattern = new RegExp(assignment.source.replace("FLAG", key), assignment.flags);
  let next: string | undefined;
  // An apparent assignment may be inside a quoted multiline value. Check that
  // changing it changes only the effective flag before touching the file.
  const valid = (candidate: string) => {
    const after = parse(candidate);
    if (after[key] !== value) return false;
    delete after[key];
    const { [key]: _previous, ...other } = before;
    return JSON.stringify(after) === JSON.stringify(other);
  };
  for (const match of [...source.matchAll(pattern)].reverse()) {
    const index = match.index;
    const candidate = source.slice(0, index) + match[1] + value + match[2] + source.slice(index + match[0].length);
    if (valid(candidate)) { next = candidate; break; }
  }
  if (next !== undefined) return next;
  const newline = source.match(/\r\n|\n|\r/)?.[0] ?? (process.platform === "win32" ? "\r\n" : "\n");
  next = source + (source && !/[\r\n]$/.test(source) ? newline : "") + key + "=" + value + newline;
  if (!valid(next)) throw new Error("BREKTRA could not safely update the private .env file. Check its formatting on the host.");
  return next;
}

async function readEnv(path: string) {
  try {
    const file = await lstat(path);
    if (!file.isFile() || file.size > 1024 * 1024) throw new Error("Unsupported .env file");
    const bytes = await readFile(path);
    const source = bytes.toString("utf8");
    if (!Buffer.from(source).equals(bytes)) throw new Error("Unsupported .env encoding");
    return source;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw new Error("BREKTRA could not read the private .env file. Check its type and permissions on the host.");
  }
}

export function localFeatureSettings(path: string) {
  const agentActive = process.env[agentKey] === "1";
  const searxngEditable = !customEnv && !searchOverride && !(searxngKey in providerOverrides);
  const desiredProvider = (env: Record<string, string>) => searchProvider({ ...env, ...providerOverrides })?.name;
  const stopped = process.env.BREKTRA_AGENT_STOP === "1";
  let tail = Promise.resolve();

  function write(change: (source: string) => string, committed: (source: string) => void = () => {}) {
    const work = tail.then(async () => {
      const original = await readEnv(path);
      const next = change(original);
      if (next !== original) {
        const temporary = path + "." + randomUUID() + ".tmp";
        try {
          await writeFile(temporary, next, { flag: "wx", mode: 0o600 });
          if (await readEnv(path) !== original) throw new Error("Concurrent .env edit");
          await rename(temporary, path);
        } catch {
          throw new Error("BREKTRA could not save the private .env file. Check its permissions and retry any concurrent edits.");
        } finally {
          await unlink(temporary).catch(() => {});
        }
      }
      committed(next);
      return next;
    });
    tail = work.then(() => {}, () => {});
    return work;
  }

  function setting<T extends object>(key: typeof agentKey | typeof searchFlag, name: string,
    isActive: () => boolean, override: boolean, desired: (env: Record<string, string>, operatorManaged: boolean) => { enabled: boolean } & T) {
    const operatorManaged = customEnv || override;
    const state = (source: string) => {
      const next = desired(parse(source), operatorManaged);
      const active = isActive();
      const providerChanged = "provider" in next && next.provider !== searchProvider()?.name;
      return { ...next, active, restartRequired: next.enabled !== active || (next.enabled && providerChanged), operatorManaged };
    };
    async function save(enabled: boolean) {
      if (operatorManaged) throw Object.assign(new Error(`${name} is configured by the server launch environment.`), { status: 403 });
      return state(await write(original => {
        if (enabled && key === searchFlag && !desiredProvider(parse(original))) {
          throw Object.assign(new Error("Configure a SearXNG URL or Brave Search API key in the private .env file first."), { status: 400 });
        }
        return updateEnv(original, key, enabled ? "1" : "0");
      }));
    }
    return { status: async () => state(operatorManaged ? "" : await readEnv(path)), save };
  }
  return {
    agent: setting(agentKey, "The AI Agent", () => agentActive, agentOverride, (env, managed) => ({
      enabled: managed ? agentActive : env[agentKey] === "1",
      stopped,
    })),
    publicSearch: setting(searchFlag, "Public Web Search", publicSearchConfigured, searchOverride, (env, managed) => {
      const provider = managed ? searchProvider()?.name : desiredProvider(env);
      return { enabled: managed ? publicSearchConfigured() : !!provider && env[searchFlag] !== "0", providerConfigured: !!provider, provider };
    }),
    searxngEditable,
    async connectSearxng(url: string) {
      if (!searxngEditable) throw Object.assign(new Error("The launch environment controls this search connection."), { status: 403 });
      await write(original => updateEnv(updateEnv(original, searxngKey, url), searchFlag, "1"), () => {
        process.env[searxngKey] = url;
        process.env[searchFlag] = "1";
      });
    },
  };
}
