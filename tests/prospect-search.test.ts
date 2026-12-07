import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverProspects, qualifyProspects } from "../server/prospect-search.ts";
import { robotsAllows } from "../server/enrichment.ts";
import { searchProvider } from "../server/search-provider.ts";

const input = { role: "Founder", sector: "Software", geography: "UK", companySize: "11–50", exclusions: "Agency", includeLinkedIn: true };
const hits = (results: { url: string; title: string; description: string }[]) => Response.json({ web: { results } });
const brave = { name: "brave", key: "test-key" } as const;

test("discovery checks the published title and ties secondary contact details to the same employer", async () => {
  const sources = [
    { url: "https://example.com/team", title: "Example Co", excerpt: "Ann Example, Operations Director at Example Co. Sam Example, Board Chair at Example Co." },
    { url: "https://example.com/contact", title: "Example Co", excerpt: "Ann Example at Example Co: ann.example@example.com" },
    { url: "https://another.example/team", title: "Different Co", excerpt: "Sam Example at Different Co: sam.example@another.example" },
  ];
  const result = await qualifyProspects({ ...input, role: "Director of Operations", sector: "", companySize: "", geography: "", exclusions: "" },
    sources, AbortSignal.timeout(1000), async () => Response.json({ message: { content: JSON.stringify({ candidates: [
      { source: 0, name: "Ann Example", title: "Operations Director", company: "Example Co", email: "ann.example@example.com", checks: [] },
      { source: 0, name: "Sam Example", title: "Board Chair", company: "Example Co", email: "sam.example@another.example",
        checks: [{ criterion: "role", status: "match", source: 0, quote: "Board Chair" }] },
    ] }) } }), true);
  assert.equal(result.candidates[0].fit, "match");
  assert.equal(result.candidates[0].email, "ann.example@example.com");
  assert.equal(result.candidates[0].evidence[1].url, sources[1].url);
  assert.equal(result.candidates[1].fit, "conflict");
  assert.equal(result.candidates[1].email, "");
});

test("discovery respects robots groups, wildcards, longest matches and encoded paths", () => {
  const allows = robotsAllows([
    "User-agent: *", "Disallow: /", "User-agent: BREKTRA-CompanyEvidence",
    "Disallow: /private*", "Allow: /private/public$", "Disallow: /café",
    "User-agent: unrelated", "Disallow: /team",
  ].join("\n"));
  assert.ok(allows(new URL("https://example.com/team")));
  assert.ok(allows(new URL("https://example.com/private/public")));
  assert.ok(!allows(new URL("https://example.com/private/public/hidden")));
  assert.ok(!allows(new URL("https://example.com/%70rivate")));
  assert.ok(!allows(new URL("https://example.com/caf%C3%A9")));
});

test("public search uses the index and keeps only grounded candidate facts and checks", async () => {
  const calls: string[] = [];
  const request: typeof fetch = async (resource, options) => {
    const url = new URL(String(resource));
    calls.push(url.hostname);
    if (url.hostname === "api.search.brave.com") {
      assert.equal(new Headers(options?.headers).get("X-Subscription-Token"), "test-key");
      if (!url.searchParams.get("q")?.includes("NOT site:linkedin.com")) return hits([
        { url: "https://uk.linkedin.com/in/ann-example/en?tracking=1", title: "Ann Example", description: "<strong>Founder</strong> of Alpha Software" },
      ]);
      return hits([
        { url: "https://alpha.example.com/about", title: "Alpha Software", description: "Alpha Software is a UK company." },
        { url: "https://other.example.com/team", title: "Other company", description: "11–50 employees" },
        { url: "https://127.0.0.1/private", title: "Private", description: "Rejected" },
      ]);
    }
    assert.equal(new Headers(options?.headers).get("X-Subscription-Token"), null);
    const sources = JSON.parse(JSON.parse(String(options?.body)).messages[1].content).sources;
    assert.equal(sources.length, 3);
    return Response.json({ message: { content: JSON.stringify({ candidates: [
      { source: 2, name: "Ann Example", title: "Founder", company: "Alpha Software", email: "ann@example.com", checks: [
        { criterion: "role", status: "match", source: 2, quote: "Founder of Alpha Software" },
        { criterion: "geography", status: "match", source: 0, quote: "Alpha Software is a UK company." },
        { criterion: "sector", status: "match", source: 0, quote: "We develop software" },
        { criterion: "companySize", status: "match", source: 1, quote: "11–50 employees" },
      ] },
      { source: 2, name: "Made Up", title: "Founder", company: "Alpha Software", email: "", checks: [] },
    ] }) } });
  };
  const result = await discoverProspects(input, brave, AbortSignal.timeout(1000), request);
  assert.deepEqual(calls, ["api.search.brave.com", "api.search.brave.com", "127.0.0.1"]);
  assert.equal(result.candidates.length, 1);
  const [candidate] = result.candidates;
  assert.equal(candidate.profileUrl, "https://www.linkedin.com/in/ann-example");
  assert.equal(candidate.email, "");
  assert.equal(candidate.fit, "unknown");
  assert.deepEqual(candidate.checks.map(check => check.status), ["match", "unknown", "match", "unknown", "unknown"]);
});

test("disabling LinkedIn excludes even incidental LinkedIn hits and skips qualification for empty evidence", async () => {
  let calls = 0;
  const result = await discoverProspects({ ...input, includeLinkedIn: false }, brave, AbortSignal.timeout(1000), async () => {
    calls++;
    return hits([{ url: "https://www.linkedin.com/in/ann-example", title: "Ann Example", description: "Founder" }]);
  });
  assert.equal(calls, 1);
  assert.deepEqual(result.candidates, []);
  assert.deepEqual(result.sources, []);
});

test("SearXNG searches without credentials and grounds a buying signal in a separate Threads result", async () => {
  const provider = searchProvider({ BREKTRA_SEARXNG_URL: "http://127.0.0.1:8080", BREKTRA_BRAVE_SEARCH_KEY: "unused" });
  assert.equal(provider?.name, "searxng");
  assert.equal(searchProvider({ BREKTRA_SEARXNG_URL: "http://user:pass@search.example.com" }), undefined);
  const result = await discoverProspects({
    ...input, includeThreads: true, buyingSignal: "seeking a Unity co-development partner",
  }, provider, AbortSignal.timeout(1000), async (resource, options) => {
    const url = new URL(String(resource));
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("X-Subscription-Token"), null);
    assert.equal(headers.get("Authorization"), null);
    if (url.pathname === "/search") {
      assert.equal(url.origin, "http://127.0.0.1:8080");
      assert.equal(url.searchParams.get("format"), "json");
      assert.equal(options?.redirect, "error");
      const query = url.searchParams.get("q");
      assert.ok(query);
      if (query.endsWith("site:threads.com")) return Response.json({ results: [
        { url: "https://www.threads.com/@alpha/post/example", title: "Alpha Software", content: "Alpha Software is seeking a Unity co-development partner." },
      ] });
      if (query.includes("NOT site:linkedin.com")) {
        assert.match(query, /seeking a Unity co-development partner/);
        return Response.json({ results: [] });
      }
      return Response.json({ results: [
        { url: "https://www.linkedin.com/in/ann-example", title: "Ann Example", content: "Founder of Alpha Software" },
      ] });
    }
    const sources = JSON.parse(JSON.parse(String(options?.body)).messages[1].content).sources;
    assert.equal(sources.length, 2);
    return Response.json({ message: { content: JSON.stringify({ candidates: [
      { source: 0, name: "Ann Example", title: "Founder", company: "Alpha Software", email: "", checks: [
        { criterion: "buyingSignal", status: "match", source: 1, quote: "seeking a Unity co-development partner" },
      ] },
    ] }) } });
  });
  assert.deepEqual(result.candidates[0].checks.find(check => check.criterion === "buyingSignal"), {
    criterion: "buyingSignal", status: "match", quote: "seeking a Unity co-development partner",
    url: "https://www.threads.com/@alpha/post/example",
  });
});
