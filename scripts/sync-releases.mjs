import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");
const PRODUCTS_DIR = path.join(DATA_DIR, "products");
const CATALOG_PATH = path.join(DATA_DIR, "catalog.json");

function getGitHubHeaders() {
  const headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "GitStore-Release-Sync/1.0"
  };
  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: getGitHubHeaders() });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

function safeHttpsUrl(raw, fallback = "") {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : fallback;
  } catch {
    return fallback;
  }
}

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

async function extractAssetSha256(release, asset) {
  if (typeof asset?.digest === "string" && /^sha256:[a-f0-9]{64}$/i.test(asset.digest.trim())) {
    return asset.digest.trim().slice(7).toLowerCase();
  }
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const lowerAsset = String(asset?.name || "").toLowerCase();
  const candidates = [`${lowerAsset}.sha256`, `${lowerAsset}.sha256sum`, "sha256sums.txt", "checksums.txt", "sha256.txt"];
  const checksumAsset = assets.find((a) => candidates.includes(String(a.name || "").toLowerCase()));
  if (checksumAsset?.browser_download_url && (checksumAsset.size || 0) <= 65536) {
    try {
      const res = await fetch(checksumAsset.browser_download_url, { headers: getGitHubHeaders() });
      if (res.ok) {
        const lines = (await res.text()).split(/\r?\n/);
        const line = lines.find((l) => l.toLowerCase().includes(lowerAsset)) || lines[0] || "";
        const m = line.match(/\b([a-f0-9]{64})\b/i);
        if (m) return m[1].toLowerCase();
      }
    } catch {}
  }
  return null;
}

function isReleaseBackedProduct(p) {
  if (!p?.repoOwner || !p?.repoName || !p?.assetName) return false;
  if (/^https?:\/\//i.test(p.assetName)) return false;
  if (p.category === "web-template") return false;
  const lower = p.assetName.toLowerCase();
  if (lower.endsWith(".md") || lower.endsWith(".json") || lower === "source-archive.zip") return false;
  return /^[A-Za-z0-9_.-]+$/.test(p.repoOwner) && /^[A-Za-z0-9_.-]+$/.test(p.repoName);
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
