import fs from "node:fs/promises";
import path from "node:path";
import {
  DATA_DIR,
  PRODUCTS_DIR,
  fetchJson,
  isValidRepoPart,
  safeHttpsUrl,
  extractAssetSha256
} from "./lib/github.mjs";
import { writeProductBadge } from "./lib/badge.mjs";
import { writeCatalogFeeds } from "./lib/feed.mjs";

const CATALOG_PATH = path.join(DATA_DIR, "catalog.json");
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function getExtension(filename = "") {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".tar.gz")) return ".tar.gz";
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(dot) : "";
}

function findMatchingAsset(assets, oldAssetName) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const exact = assets.find((a) => a.name === oldAssetName);
  if (exact) return exact;

  const ext = getExtension(oldAssetName);
  if (!ext) return null;
  const sameExt = assets.filter((a) => a.name.toLowerCase().endsWith(ext));
  return sameExt.length === 1 ? sameExt[0] : null;
}

function isReleaseBackedProduct(p) {
  if (!p?.repoOwner || !p?.repoName || !p?.assetName) return false;
  if (/^https?:\/\//i.test(p.assetName)) return false;
  if (p.category === "web-template") return false;
  const lower = p.assetName.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".json") || lower === "source-archive.zip") return false;
  return isValidRepoPart(p.repoOwner) && isValidRepoPart(p.repoName);
}

function isLiveWebProduct(p) {
  const url = String(p?.downloadUrl || "");
  return /^https?:\/\//i.test(url) && !/^https?:\/\/github\.com\/[^/]+\/[^/]+\/(releases|archive)\//i.test(url);
}

async function checkLiveUrlHealth(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    let res = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal });
    }
    return {
      ok: res.ok,
      status: res.status,
      checkedAt: new Date().toISOString(),
      error: res.ok ? "" : `HTTP ${res.status}`
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      checkedAt: new Date().toISOString(),
      error: err?.name === "AbortError" ? "Timeout (8s)" : (err?.message || "Unreachable")
    };
  } finally {
    clearTimeout(timer);
  }
}

function computeTrendingScore({ stars = 0, starDelta7d = 0, releaseDownloads = 0, pushedAt = "" }) {
  const pushedMs = Date.parse(pushedAt || "");
  const ageDays = Number.isFinite(pushedMs) ? Math.max(0, (Date.now() - pushedMs) / 86400000) : 999;
  const recencyBoost = ageDays <= 7 ? 20 : (ageDays <= 30 ? 8 : 0);
  const velocityScore = Math.max(0, starDelta7d) * 3;
  const dlScore = Math.log10(Math.max(0, releaseDownloads) + 1) * 5;
  const starBase = Math.log10(Math.max(0, stars) + 1) * 4;
  return Math.round((velocityScore + dlScore + starBase + recencyBoost) * 100) / 100;
}

function updateStarsHistory(history, currentStars, nowIso) {
  const today = nowIso.slice(0, 10);
  const cutoffMs = Date.now() - SEVEN_DAYS_MS;
  const list = Array.isArray(history) ? history.filter((h) => h && h.date && Date.parse(h.date) >= cutoffMs) : [];
  const existingIdx = list.findIndex((h) => h.date === today);
  if (existingIdx >= 0) {
    list[existingIdx].stars = currentStars;
  } else {
    list.push({ date: today, stars: currentStars });
  }
  list.sort((a, b) => a.date.localeCompare(b.date));
  const baseline = list[0]?.stars ?? currentStars;
  return {
    history: list.slice(-8),
    starDelta7d: Math.max(0, currentStars - baseline)
  };
}

async function main() {
  const catalogRaw = await fs.readFile(CATALOG_PATH, "utf8");
  const catalog = JSON.parse(catalogRaw);
  const products = Array.isArray(catalog.products) ? catalog.products : [];
  const nowIso = new Date().toISOString();
  let releaseUpdatedCount = 0;
  let telemetryUpdatedCount = 0;

  for (const product of products) {
    if (!isValidRepoPart(product?.repoOwner) || !isValidRepoPart(product?.repoName)) continue;

    const detailPath = path.resolve(PRODUCTS_DIR, `${product.id}.json`);
    if (!detailPath.startsWith(PRODUCTS_DIR + path.sep)) continue;

    try {
      const detailRaw = await fs.readFile(detailPath, "utf8");
      const detail = JSON.parse(detailRaw);
      let detailChanged = false;

      // 1. Fetch live GitHub repo stats for star-delta velocity & activity
      const repoData = await fetchJson(
        `https://api.github.com/repos/${encodeURIComponent(product.repoOwner)}/${encodeURIComponent(product.repoName)}`
      );

      const currentStars = typeof repoData?.stargazers_count === "number"
        ? repoData.stargazers_count
        : (product.stars || 0);
      const pushedAt = repoData?.pushed_at || product.pushedAt || product.publishedAt || nowIso;

      const { history, starDelta7d } = updateStarsHistory(detail.starsHistory, currentStars, nowIso);
      let releaseDownloads = product.releaseDownloads || detail.releaseDownloads || 0;

      // 2. Check latest GitHub Releases & asset download counts for release-backed products
      if (isReleaseBackedProduct(product)) {
        const releases = await fetchJson(
          `https://api.github.com/repos/${encodeURIComponent(product.repoOwner)}/${encodeURIComponent(product.repoName)}/releases?per_page=5`
        );
        if (Array.isArray(releases) && releases.length > 0) {
          releaseDownloads = releases.reduce(
            (sum, rel) => sum + (rel.assets || []).reduce((aSum, a) => aSum + (Number(a.download_count) || 0), 0),
            0
          );

          const latest = releases.find((r) => !r.draft && !r.prerelease) || releases[0];
          if (latest?.tag_name && latest.tag_name !== product.version) {
            const asset = findMatchingAsset(latest.assets, product.assetName);
            if (asset) {
              const sha256 = await extractAssetSha256(latest, asset);
              const releaseNotes = typeof latest.body === "string" ? latest.body.trim().slice(0, 4000) : "";
              const safeDownloadUrl = safeHttpsUrl(asset.browser_download_url, product.downloadUrl);

              product.version = latest.tag_name;
              product.assetName = asset.name;
              product.downloadUrl = safeDownloadUrl;
              product.publishedAt = nowIso;

              detail.version = latest.tag_name;
              detail.assetName = asset.name;
              detail.downloadUrl = safeDownloadUrl;
              detail.assetSizeBytes = asset.size;
              detail.sha256 = sha256 || detail.sha256 || null;
              detail.releaseNotes = releaseNotes || detail.releaseNotes || "";
              detail.publishedAt = nowIso;

              releaseUpdatedCount += 1;
              detailChanged = true;
              console.log(`Updated ${product.id} -> ${latest.tag_name} (${asset.name})`);
            } else {
              console.log(`Skipping release bump for ${product.id}: no matching asset for ${product.assetName} in ${latest.tag_name}`);
            }
          }
        }
      }

      const trendingScore = computeTrendingScore({
        stars: currentStars,
        starDelta7d,
        releaseDownloads,
        pushedAt
      });

      if (
        product.stars !== currentStars ||
        product.starDelta7d !== starDelta7d ||
        product.releaseDownloads !== releaseDownloads ||
        product.trendingScore !== trendingScore ||
        product.pushedAt !== pushedAt
      ) {
        product.stars = currentStars;
        product.starDelta7d = starDelta7d;
        product.releaseDownloads = releaseDownloads;
        product.trendingScore = trendingScore;
        product.pushedAt = pushedAt;

        detail.stars = currentStars;
        detail.forks = repoData?.forks_count ?? detail.forks ?? 0;
        detail.language = repoData?.language || detail.language || "N/A";
        detail.license = repoData?.license?.spdx_id || detail.license || "NONE";
        detail.openIssues = repoData?.open_issues_count ?? detail.openIssues ?? 0;
        detail.starDelta7d = starDelta7d;
        detail.releaseDownloads = releaseDownloads;
        detail.trendingScore = trendingScore;
        detail.pushedAt = pushedAt;
        detail.starsHistory = history;

        detailChanged = true;
        telemetryUpdatedCount += 1;
      }

      if (isLiveWebProduct(product)) {
        const health = await checkLiveUrlHealth(product.downloadUrl);
        const prevHealth = product.linkHealth || {};
        if (prevHealth.ok !== health.ok || prevHealth.status !== health.status || prevHealth.error !== health.error) {
          telemetryUpdatedCount += 1;
        }
        product.linkHealth = health;
        detail.linkHealth = health;
        detailChanged = true;
        if (!health.ok) {
          console.warn(`DEAD_WEB_LINK: ${product.id} (${product.downloadUrl}) -> ${health.error}`);
        }
      }

      if (detailChanged) {
        await fs.writeFile(detailPath, JSON.stringify(detail, null, 2) + "\n", "utf8");
        await writeProductBadge(product);
      }
    } catch (err) {
      console.warn(`Failed syncing ${product.repoOwner}/${product.repoName}: ${err.message}`);
    }
  }

  if (releaseUpdatedCount > 0 || telemetryUpdatedCount > 0) {
    catalog.generatedAt = nowIso;
    if (releaseUpdatedCount > 0) {
      catalog.batchNumber = (catalog.batchNumber || 0) + 1;
    }
    await fs.writeFile(CATALOG_PATH, JSON.stringify(catalog, null, 2) + "\n", "utf8");
    await writeCatalogFeeds(catalog);
  }

  console.log(`Auto-sync complete. Releases updated: ${releaseUpdatedCount}, telemetry updated: ${telemetryUpdatedCount}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
