import { lookup, resolveMx } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import type { Enrichment } from "../shared/outreach.ts";
import { id, now } from "./domain.ts";

// IPv6 is conservatively excluded from fetching in this first public-page
// adapter. That also excludes mapped IPv4, link-local and metadata endpoints.
export function publicIPv4(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b] = address.split(".").map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
    (a === 198 && [18, 19, 51].includes(b)) || (a === 203 && b === 0));
}
export function checkedUrl(value: string): URL {
  const url = new URL(value);
  const host = url.hostname.replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") ||
      host === "localhost" || /(^|\.)(linkedin\.(com|cn)|lnkd\.in|googleapis\.com)$/.test(host))
    throw new Error("Use a public HTTPS company website, without credentials or a custom port. LinkedIn profile enrichment requires its separate account adapter.");
  url.hash = "";
  return url;
}
type PageScope = { origin: string; signal: AbortSignal; robots?: boolean; allows?: (url: URL) => boolean };
async function publicPage(value: string, redirects = 0, scope?: PageScope): Promise<{ url: string; html: string }> {
  const url = checkedUrl(value);
  if (scope && url.origin !== scope.origin) throw new Error("A research source redirected outside the approved site.");
  if (scope?.allows && !scope.allows(url)) throw new Error("This page is excluded by the website’s robots.txt.");
  scope?.signal.throwIfAborted();
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (!addresses.length || addresses.some((a) => !publicIPv4(a.address))) throw new Error("Private, reserved and local network websites cannot be enriched.");
  const pinned = addresses[0].address;
  return new Promise((resolve, reject) => {
    // Pin the validated address for the TLS request; do not resolve it a second
    // time during connection (DNS rebinding). Certificate verification stays on.
    const req = request(url, { signal: scope?.signal, family: 4, headers: { "User-Agent": "BREKTRA-CompanyEvidence/1.0", Accept: scope?.robots ? "text/plain" : "text/html", "Accept-Encoding": "identity" },
      lookup: (_hostname, _options, callback) => callback(null, pinned, 4),
    }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode || 0) && res.headers.location) {
        res.resume();
        if (redirects >= 3) { reject(new Error("The company website redirected too many times.")); return; }
        try { publicPage(new URL(res.headers.location, url).href, redirects + 1, scope).then(resolve, reject); }
        catch { reject(new Error("The company website returned an invalid redirect.")); }
        return;
      }
      if (scope?.robots && [404, 410].includes(res.statusCode || 0)) {
        res.resume(); resolve({ url: url.href, html: "" }); return;
      }
      if (scope?.allows && /\b(?:noindex|nosnippet|noai)\b/i.test(String(res.headers["x-robots-tag"] || ""))) {
        res.resume(); reject(new Error("This page excludes automated text reuse.")); return;
      }
      const contentType = scope?.robots ? "text/plain" : "text/html";
      if (res.statusCode !== 200 || !String(res.headers["content-type"] || "").includes(contentType)) {
        res.resume(); reject(new Error("The website did not return a readable HTML company page.")); return;
      }
      let size = 0;
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 512000) { res.destroy(); req.destroy(new Error("The page exceeds the 500 KB evidence limit.")); }
        else chunks.push(chunk);
      });
      res.once("error", () => reject(new Error("The company page could not be read completely.")));
      res.once("end", () => resolve({ url: url.href, html: Buffer.concat(chunks).toString("utf8") }));
    });
    req.setTimeout(12000, () => req.destroy(new Error("The company website timed out.")));
    req.once("error", () => reject(new Error("Unable to securely read the company website.")));
    req.end();
  });
}
const clean = (value: string) => value.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " ")
  .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

function robotsPath(value: string) {
  return value.replace(/[^\x00-\x7f]+/g, encodeURIComponent).replace(/%[\da-f]{2}/gi, match => {
    const byte = String.fromCharCode(parseInt(match.slice(1), 16));
    return /[a-z0-9._~-]/i.test(byte) ? byte : match.toUpperCase();
  });
}

function matchRobotsPath(target: string, parts: string[], anchored: boolean) {
  if (!target.startsWith(parts[0])) return false;
  if (parts.length === 1) return !anchored || target === parts[0];
  let offset = parts[0].length;
  for (const part of parts.slice(1, -1)) {
    const next = target.indexOf(part, offset);
    if (next < 0) return false;
    offset = next + part.length;
  }
  const last = parts.at(-1)!;
  return anchored ? target.endsWith(last) && offset <= target.length - last.length : target.includes(last, offset);
}

export function robotsAllows(text: string) {
  const groups: { agents: string[]; rules: { path: string; allow: boolean }[]; hasRule: boolean }[] = [];
  let group: typeof groups[number] | undefined;
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*?)\s*(?:#.*)?$/i.exec(line);
    if (!match) continue;
    const directive = match[1].toLowerCase();
    if (directive === "user-agent") {
      if (!match[2]) continue;
      if (!group || group.hasRule) {
        group = { agents: [], rules: [], hasRule: false };
        groups.push(group);
      }
      group.agents.push(match[2].toLowerCase());
    } else if (group) {
      group.hasRule = true;
      if (match[2].startsWith("/")) group.rules.push({ path: robotsPath(match[2]), allow: directive === "allow" });
    }
  }
  const specific = groups.filter(item => item.agents.includes("brektra-companyevidence"));
  const rules = (specific.length ? specific : groups.filter(item => item.agents.includes("*"))).flatMap(item => item.rules)
    .map(rule => ({
      ...rule,
      length: rule.path.replaceAll("*", "").replace(/\$$/, "").length,
      anchored: rule.path.endsWith("$"),
      parts: rule.path.replace(/\$$/, "").split(/\*+/),
    }));
  return (url: URL) => {
    const target = robotsPath(url.pathname + url.search);
    const rule = rules.filter(item => matchRobotsPath(target, item.parts, item.anchored))
      .sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow))[0];
    return !rule || rule.allow;
  };
}
export async function researchProspectPage(value: string, signal: AbortSignal) {
  const url = checkedUrl(value);
  if (/(^|\.)(facebook\.com|instagram\.com|threads\.(net|com)|x\.com|twitter\.com|tiktok\.com)$/.test(url.hostname.replace(/\.$/, "")))
    throw new Error("Enter a public company website or a permitted directory page.");
  const scope = { origin: url.origin, signal };
  const robots = await publicPage(new URL("/robots.txt", url).href, 0, { ...scope, robots: true });
  const page = await publicPage(url.href, 0, { ...scope, allows: robotsAllows(robots.html) });
  const meta = page.html.match(/<meta\b[^>]*>/gi) || [];
  if (meta.some(tag => /\bname\s*=\s*["'](?:robots|brektra-companyevidence)["']/i.test(tag) &&
      /\b(?:noindex|nosnippet|noai)\b/i.test(tag))) throw new Error("This page excludes automated text reuse.");
  const title = extractEvidence(page.html).title.slice(0, 180);
  const body = page.html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ||
    page.html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || page.html;
  // Prefer the current entry when a roster lists successive terms newest first.
  const terms = [...body.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].flatMap(heading => {
    const interval = /^(20\d{2})\s*[-–—]\s*20\d{2}$/.exec(clean(heading[1]));
    return interval ? [{ year: Number(interval[1]), offset: heading.index }] : [];
  });
  const relevant = terms.length >= 2 && terms[0].year > terms[1].year ? body.slice(0, terms[1].offset) : body;
  const excerpt = clean(relevant.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(nav|footer|form|noscript|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, " "));
  if (!excerpt) throw new Error("This page did not contain readable public text.");
  return { url: page.url, title, excerpt };
}
export function extractEvidence(html: string) {
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const title = clean(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").slice(0, 500);
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  const description = tags.find((tag) => /(?:name|property)\s*=\s*["'](?:description|og:description)["']/i.test(tag));
  const summary = clean(description?.match(/content\s*=\s*(["'])([\s\S]*?)\1/i)?.[2] || "").slice(0, 3000);
  const listedEmails = [...new Set((html.match(/href\s*=\s*["']mailto:([^\s"'<>?]+)/gi) || []).map((v) =>
    v.replace(/^.*mailto:/i, "").toLowerCase()).filter((v) => /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(v)))].slice(0, 20);
  return { title, summary, listedEmails };
}
export async function researchCompany(url: string, signal: AbortSignal) {
  const page = await publicPage(url, 0, { origin: checkedUrl(url).origin, signal });
  return { url: page.url, observedAt: now(), ...extractEvidence(page.html) };
}
export async function enrichCompany(leadId: string, website: string, email = "",
  page = publicPage, mx: typeof resolveMx = resolveMx): Promise<Enrichment> {
  const result = await page(checkedUrl(website).href);
  let emailDomainStatus: Enrichment["emailDomainStatus"] = "not_checked";
  if (email) {
    try { emailDomainStatus = (await mx(email.split("@")[1])).some((r) => r.exchange && r.exchange !== ".") ? "has_mx" : "no_mx"; }
    catch { emailDomainStatus = "not_checked"; }
  }
  return { id: id(), leadId, sourceUrl: result.url, checkedAt: now(), ...extractEvidence(result.html), emailDomainStatus, status: "pending" };
}
