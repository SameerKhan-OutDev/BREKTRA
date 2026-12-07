export type SearchProvider = { name: "searxng"; endpoint: URL } | { name: "brave"; key: string };

export function searchProvider(env: Record<string, string | undefined> = process.env): SearchProvider | undefined {
  const searxng = env.BREKTRA_SEARXNG_URL?.trim();
  if (searxng) {
    if (!URL.canParse(searxng)) return;
    const endpoint = new URL(searxng);
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) return;
    endpoint.pathname = endpoint.pathname.replace(/\/+$/, "") + "/search";
    return { name: "searxng", endpoint };
  }
  const key = env.BREKTRA_BRAVE_SEARCH_KEY?.trim();
  if (key) return { name: "brave", key };
}
