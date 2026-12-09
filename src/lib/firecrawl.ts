import Firecrawl from "@mendable/firecrawl-js";

export type Page = { url: string; title: string; markdown: string };

// Low-quality sites that rewrite other sources. Matched against the hostname.
const BLOCKLIST = [
  "pinterest.com",
  "quora.com",
  "medium.com",
  "linkedin.com",
  "facebook.com",
  "tiktok.com",
  // Short posts with no sources. Tests returned 855 to 1,322 chars each.
  "instagram.com",
  // Search sometimes returns google.com/goto redirect links. Their session ID
  // changes every search, so dedupe can never match them. Skip them.
  "google.com",
];

// Each page is cut to this many characters before it goes to Claude.
// 5 pages x 8k chars keeps the prompt near 10k tokens.
export const MAX_PAGE_CHARS = 8000;

function isBlocked(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return BLOCKLIST.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return true; // A URL that does not parse is not worth scraping.
  }
}

// Endings that point to another format of the same page, like a paper's
// /full (HTML) and /pdf versions on frontiersin.org.
const FORMAT_SUFFIXES = /\/(full|pdf|abstract|epdf|html|fulltext)$|\.pdf$/;

// The form used to compare URLs for dedupe. 2 URLs with the same key count as 1 page.
// Drops "www.", the query string, the #fragment, a trailing slash, and a format suffix.
export function urlKey(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    let path = u.pathname.replace(/\/+$/, "");
    path = path.replace(FORMAT_SUFFIXES, "").replace(/\/+$/, "");
    return `${host}${path}`.toLowerCase();
  } catch {
    return url;
  }
}

export function makeFirecrawl(apiKey: string) {
  return new Firecrawl({ apiKey });
}

// Search the past week, then drop URLs already seen and blocked domains.
// Search without scraping costs about 2 credits for 10 results.
export async function searchNew(
  fc: ReturnType<typeof makeFirecrawl>,
  query: string,
  seenUrls: Set<string>,
  keep = 5,
) {
  const res = await fc.search(query, { limit: 10, tbs: "qdr:w" });
  const results = (res.web ?? []).flatMap((r) =>
    "url" in r && typeof r.url === "string"
      ? [{ url: r.url, title: String(r.title ?? "") }]
      : [],
  );
  // Compare by key, and add each kept result's key so 1 search can't return
  // the same page twice (e.g. /full and /pdf both in today's results).
  const seen = new Set([...seenUrls].map(urlKey));
  const fresh: typeof results = [];
  for (const r of results) {
    const key = urlKey(r.url);
    if (seen.has(key) || isBlocked(r.url)) continue;
    seen.add(key);
    fresh.push(r);
  }
  return { found: results.length, fresh: fresh.slice(0, keep) };
}

// Scrape each URL (1 credit each). A failed page is reported, not thrown,
// so 1 bad site does not sink the whole run.
export async function scrapeMany(
  fc: ReturnType<typeof makeFirecrawl>,
  targets: { url: string; title: string }[],
) {
  const settled = await Promise.allSettled(
    targets.map((t) =>
      fc.scrape(t.url, { formats: ["markdown"], onlyMainContent: true }),
    ),
  );
  const pages: Page[] = [];
  const failed: { url: string; error: string }[] = [];
  settled.forEach((s, i) => {
    const t = targets[i]!;
    if (s.status === "fulfilled" && s.value.markdown) {
      pages.push({
        url: t.url,
        title: t.title,
        markdown: s.value.markdown.slice(0, MAX_PAGE_CHARS),
      });
    } else {
      const error =
        s.status === "rejected" ? String(s.reason) : "empty markdown";
      failed.push({ url: t.url, error });
    }
  });
  return { pages, failed };
}
