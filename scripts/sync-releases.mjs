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

const CATALOG_PATH = path.join(DATA_DIR, "catalog.json");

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

async function main() {
  const catalogRaw = await fs.readFile(CATALOG_PATH, "utf8");
  const catalog = JSON.parse(catalogRaw);
  const products = Array.isArray(catalog.products) ? catalog.products : [];
  const nowIso = new Date().toISOString();
  let updatedCount = 0;

  for (const product of products) {
    if (!isReleaseBackedProduct(product)) continue;

    try {
      const releases = await fetchJson(
        `https://api.github.com/repos/${encodeURIComponent(product.repoOwner)}/${encodeURIComponent(product.repoName)}/releases?per_page=5`
      );
      if (!Array.isArray(releases) || releases.length === 0) continue;

      const latest = releases.find((r) => !r.draft && !r.prerelease) || releases[0];
      if (!latest?.tag_name || latest.tag_name === product.version) continue;

      const asset = findMatchingAsset(latest.assets, product.assetName);
      if (!asset) {
        console.log(`Skipping ${product.id}: no matching asset for ${product.assetName} in ${latest.tag_name}`);
        continue;
      }

      const detailPath = path.resolve(PRODUCTS_DIR, `${product.id}.json`);
      if (!detailPath.startsWith(PRODUCTS_DIR + path.sep)) continue;

      const detailRaw = await fs.readFile(detailPath, "utf8");
      const detail = JSON.parse(detailRaw);

      const sha256 = await extractAssetSha256(latest, asset);
      const releaseNotes = typeof latest.body === "string" ? latest.body.trim().slice(0, 4000) : "";
      const safeDownloadUrl = safeHttpsUrl(asset.browser_download_url, product.downloadUrl);

      product.version = latest.tag_name;
      product.assetName = asset.name;
      product.downloadUrl = safeDownloadUrl;
      product.pushedAt = latest.published_at || nowIso;
      product.publishedAt = nowIso;

      detail.version = latest.tag_name;
      detail.assetName = asset.name;
      detail.downloadUrl = safeDownloadUrl;
      detail.assetSizeBytes = asset.size;
      detail.sha256 = sha256 || detail.sha256 || null;
      detail.releaseNotes = releaseNotes || detail.releaseNotes || "";
      detail.publishedAt = nowIso;

      await fs.writeFile(detailPath, JSON.stringify(detail, null, 2) + "\n", "utf8");
      updatedCount += 1;
      console.log(`Updated ${product.id} -> ${latest.tag_name} (${asset.name})`);
    } catch (err) {
      console.warn(`Failed checking ${product.repoOwner}/${product.repoName}: ${err.message}`);
    }
  }

  if (updatedCount > 0) {
    catalog.generatedAt = nowIso;
    catalog.batchNumber = (catalog.batchNumber || 0) + 1;
    await fs.writeFile(CATALOG_PATH, JSON.stringify(catalog, null, 2) + "\n", "utf8");
  }

  console.log(`Auto-sync complete. Updated ${updatedCount} product(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
