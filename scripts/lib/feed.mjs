import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./github.mjs";

const SITE_URL = "https://rohitpvt.github.io/GitStore";
export const RSS_FEED_PATH = path.join(DATA_DIR, "feed.xml");
export const JSON_FEED_PATH = path.join(DATA_DIR, "feed.json");

function escapeXml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toRfc2822(iso) {
  const ms = Date.parse(iso || "");
  return new Date(Number.isFinite(ms) ? ms : Date.now()).toUTCString();
}

export function renderRssXml(catalog = {}) {
  const products = [...(catalog.products || [])]
    .sort((a, b) => (Date.parse(b.publishedAt || 0) || 0) - (Date.parse(a.publishedAt || 0) || 0))
    .slice(0, 30);

  const lastBuild = toRfc2822(catalog.generatedAt);
  const itemsXml = products.map((p) => {
    const itemUrl = `${SITE_URL}/product.html?id=${encodeURIComponent(p.id)}`;
    const pubDate = toRfc2822(p.publishedAt || p.pushedAt);
    const summary = [
      p.tagline || p.displayName,
      `Repo: ${p.repoOwner}/${p.repoName}`,
      `Version: ${p.version || "latest"}`,
      `Asset: ${p.assetName || "Release"}`
    ].join(" | ");

    return `    <item>
      <title>${escapeXml(`${p.displayName} (${p.version || "latest"})`)}</title>
      <link>${escapeXml(itemUrl)}</link>
      <guid isPermaLink="true">${escapeXml(itemUrl)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(p.category || "software")}</category>
      <description>${escapeXml(summary)}</description>
    </item>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>GitStore // Open Software &amp; Release Feed</title>
    <link>${SITE_URL}/</link>
    <atom:link href="${SITE_URL}/data/feed.xml" rel="self" type="application/rss+xml" />
    <description>Latest GitHub Releases, AI Agent Skills, Plugins, and Web Apps published on GitStore.</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>
${itemsXml}
  </channel>
</rss>
`;
}

export function renderJsonFeed(catalog = {}) {
  const products = [...(catalog.products || [])]
    .sort((a, b) => (Date.parse(b.publishedAt || 0) || 0) - (Date.parse(a.publishedAt || 0) || 0))
    .slice(0, 50);

  return {
    version: "https://jsonfeed.org/version/1.1",
    title: "GitStore // Open Software & Release Feed",
    home_page_url: `${SITE_URL}/`,
    feed_url: `${SITE_URL}/data/feed.json`,
    description: "Latest GitHub Releases, AI Agent Skills, Plugins, and Web Apps published on GitStore.",
    items: products.map((p) => ({
      id: p.id,
      url: `${SITE_URL}/product.html?id=${encodeURIComponent(p.id)}`,
      external_url: p.downloadUrl || p.repoUrl,
      title: `${p.displayName} (${p.version || "latest"})`,
      summary: p.tagline || "",
      image: p.iconUrl || undefined,
      date_published: p.publishedAt || catalog.generatedAt,
      authors: [{ name: `@${p.repoOwner}`, url: `https://github.com/${encodeURIComponent(p.repoOwner)}` }],
      tags: [p.category, ...(p.platforms || [])].filter(Boolean),
      _gitstore: {
        repoOwner: p.repoOwner,
        repoName: p.repoName,
        version: p.version,
        assetName: p.assetName,
        stars: p.stars ?? 0,
        starDelta7d: p.starDelta7d ?? 0,
        verifiedOwner: Boolean(p.verifiedOwner)
      }
    }))
  };
}

export async function writeCatalogFeeds(catalog) {
  await Promise.all([
    fs.writeFile(RSS_FEED_PATH, renderRssXml(catalog), "utf8"),
    fs.writeFile(JSON_FEED_PATH, JSON.stringify(renderJsonFeed(catalog), null, 2) + "\n", "utf8")
  ]);
}
