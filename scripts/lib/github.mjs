import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..", "..");
export const DATA_DIR = path.join(ROOT_DIR, "data");
export const PRODUCTS_DIR = path.join(DATA_DIR, "products");

export function getGitHubHeaders(userAgent = "GitStore-CI/1.0") {
  const headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": userAgent
  };
  if (process.env.GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

export async function fetchJson(url, userAgent) {
  const res = await fetch(url, { headers: getGitHubHeaders(userAgent) });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${url}`);
  }
  return res.json();
}

export function isValidRepoPart(value) {
  return /^[A-Za-z0-9_.-]+$/.test(String(value || ""));
}

export function safeHttpsUrl(raw, fallback = "") {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : fallback;
  } catch {
    return fallback;
  }
}

export async function extractAssetSha256(release, asset, userAgent) {
  if (typeof asset?.digest === "string" && /^sha256:[a-f0-9]{64}$/i.test(asset.digest.trim())) {
    return asset.digest.trim().slice(7).toLowerCase();
  }

  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const lowerAsset = String(asset?.name || "").toLowerCase();
  const candidates = [
    `${lowerAsset}.sha256`,
    `${lowerAsset}.sha256sum`,
    "sha256sums.txt",
    "checksums.txt",
    "sha256.txt"
  ];
  const checksumAsset = assets.find((a) => candidates.includes(String(a.name || "").toLowerCase()));
  if (checksumAsset?.browser_download_url && (checksumAsset.size || 0) <= 65536) {
    try {
      const res = await fetch(checksumAsset.browser_download_url, { headers: getGitHubHeaders(userAgent) });
      if (res.ok) {
        const lines = (await res.text()).split(/\r?\n/);
        const line = lines.find((l) => l.toLowerCase().includes(lowerAsset)) || lines[0] || "";
        const m = line.match(/\b([a-f0-9]{64})\b/i);
        if (m) return m[1].toLowerCase();
      }
    } catch {}
  }

  if (typeof release?.body === "string") {
    const lines = release.body.split(/\r?\n/);
    const matchingLine = lines.find((l) => {
      const low = l.toLowerCase();
      return (low.includes(lowerAsset) || low.includes("sha256")) && /\b[a-f0-9]{64}\b/i.test(l);
    });
    const match = matchingLine?.match(/\b([a-f0-9]{64})\b/i);
    if (match) return match[1].toLowerCase();
  }

  return null;
}
