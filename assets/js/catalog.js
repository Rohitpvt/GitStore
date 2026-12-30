// Static Catalog Loader & UI Helpers (0 Firestore reads for public browsing)

export function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function safeUrl(raw = "") {
  if (!raw) return "#";
  try {
    const parsed = new URL(String(raw));
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "#";
  } catch {
    return "#";
  }
}

export function buildGitStoreBadgeMarkdown(productId) {
  const basePath = window.location.pathname.replace(/[^/]*$/, "");
  const originBase = `${window.location.origin}${basePath}`;
  const pageUrl = `${originBase}product.html?id=${encodeURIComponent(productId)}`;
  const badgeUrl = `${originBase}data/badges/${encodeURIComponent(productId)}.svg`;
  return `[![Verified on GitStore](${badgeUrl})](${pageUrl})`;
}

export function buildInstallSnippets(product = {}, isLiveWeb = false) {
  const owner = product.repoOwner || "";
  const repo = product.repoName || "";
  if (!owner || !repo) return [];

  const slug = product.slug || repo.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
  const assetName = product.assetName || "source-archive.zip";
  const assetLower = assetName.toLowerCase();
  const downloadUrl = safeUrl(product.downloadUrl || "");
  const hasReleaseDownload = /\/releases\/download\//i.test(downloadUrl);
  const tag = product.version && product.version !== "main" && product.version !== "master"
    ? product.version
    : "";
  const isMcp = assetLower.endsWith(".mcpb") ||
    /mcp/i.test(repo) ||
    (Array.isArray(product.topics) && product.topics.some((t) => /mcp/i.test(t)));

  const snippets = [];

  if (product.category === "agent-skill") {
    snippets.push({
      id: "skill",
      label: "SKILL CLONE",
      code: `git clone https://github.com/${owner}/${repo}.git ~/.agents/skills/${slug}`
    });
  }

  if (isMcp || product.category === "plugin") {
    const mcpConfig = JSON.stringify({
      mcpServers: {
        [slug]: {
          command: "npx",
          args: ["-y", `github:${owner}/${repo}`]
        }
      }
    }, null, 2);
    if (isMcp) {
      snippets.push({ id: "mcp-json", label: "MCP JSON", code: mcpConfig, multiline: true });
    }
    snippets.push({ id: "npx", label: "NPX", code: `npx -y github:${owner}/${repo}` });
  }

  if (hasReleaseDownload && downloadUrl !== "#") {
    const isWinBinary = /\.(exe|msi|msix|appx|zip)$/i.test(assetLower);
    if (isWinBinary) {
      const psCmd = /\.(exe|msi)$/i.test(assetLower)
        ? `irm "${downloadUrl}" -OutFile "${assetName}"; Start-Process ".\\${assetName}"`
        : `irm "${downloadUrl}" -OutFile "${assetName}"`;
      snippets.push({ id: "ps", label: "POWERSHELL", code: psCmd });
    }
    snippets.push({ id: "curl", label: "CURL", code: `curl -fSL -o "${assetName}" "${downloadUrl}"` });
    const ghFlag = tag ? ` ${tag}` : "";
    snippets.push({
      id: "gh",
      label: "GH CLI",
      code: `gh release download${ghFlag} -R ${owner}/${repo} -p "${assetName}"`
    });
  }

  if (product.category === "cli-tool" && !snippets.some((s) => s.id === "npx")) {
    snippets.push({ id: "npx", label: "NPX", code: `npx -y github:${owner}/${repo}` });
  }

  if (product.category === "library-package") {
    const lang = String(product.language || "").toLowerCase();
    if (lang === "python") {
      snippets.push({ id: "pip", label: "PIP", code: `pip install git+https://github.com/${owner}/${repo}.git` });
    } else {
      snippets.push({ id: "npm", label: "NPM", code: `npm install github:${owner}/${repo}` });
    }
  }

  if (isLiveWeb || snippets.length === 0 || !["desktop-app", "android-apk"].includes(product.category)) {
    if (!snippets.some((s) => s.id === "clone")) {
      snippets.push({ id: "clone", label: "GIT CLONE", code: `git clone https://github.com/${owner}/${repo}.git` });
    }
  }

  return snippets;
}

export async function copyWithFeedback(button, text, copiedLabel = "Copied!") {
  if (!button) return;
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(text || "");
    button.textContent = copiedLabel;
    setTimeout(() => {
      button.textContent = original;
    }, 2000);
  } catch {}
}

const CACHE_VERSION = "gitstore_cache_v1";
const inFlightRequests = new Map();
const memoryCache = new Map();

function dedupedFetchJson(key, url, fetchOptions = {}) {
  if (inFlightRequests.has(key)) return inFlightRequests.get(key);
  const promise = fetch(url, fetchOptions)
    .then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });
  inFlightRequests.set(key, promise);
  return promise;
}

function readSWRStorage(storageKey, ttlMs) {
  try {
    const raw = sessionStorage.getItem(`${CACHE_VERSION}:${storageKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== "number") return null;
    return { data: parsed.data, isFresh: Date.now() - parsed.ts < ttlMs };
  } catch {
    return null;
  }
}

function writeSWRStorage(storageKey, data) {
  try {
    sessionStorage.setItem(`${CACHE_VERSION}:${storageKey}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
}

async function fetchJsonSWR(storageKey, url, ttlMs, onUpdate) {
  const mem = memoryCache.get(storageKey);
  if (mem && Date.now() - mem.ts < ttlMs) {
    return mem.data;
  }

  const cached = readSWRStorage(storageKey, ttlMs);
  if (cached) {
    memoryCache.set(storageKey, { ts: Date.now(), data: cached.data });
    if (!cached.isFresh) {
      dedupedFetchJson(`swr:${url}`, url, { cache: "no-store" })
        .then((fresh) => {
          const prevStr = JSON.stringify(cached.data);
          const nextStr = JSON.stringify(fresh);
          writeSWRStorage(storageKey, fresh);
          memoryCache.set(storageKey, { ts: Date.now(), data: fresh });
          if (prevStr !== nextStr && typeof onUpdate === "function") {
            onUpdate(fresh);
          }
        })
        .catch(() => {});
    }
    return cached.data;
  }

  const fresh = await dedupedFetchJson(`swr:${url}`, url, { cache: "no-store" });
  writeSWRStorage(storageKey, fresh);
  memoryCache.set(storageKey, { ts: Date.now(), data: fresh });
  return fresh;
}

export async function fetchGitHubCached(cacheKey, apiPath, ttlMs = 10 * 60 * 1000) {
  const fullKey = `${CACHE_VERSION}:${cacheKey}`;
  try {
    const raw = sessionStorage.getItem(fullKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts < ttlMs) return parsed.data;
    }
  } catch {}

  try {
    const data = await dedupedFetchJson(`gh:${apiPath}`, `https://api.github.com/${apiPath}`);
    try {
      sessionStorage.setItem(fullKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
    return data;
  } catch {
    return null;
  }
}

export async function loadCatalog(onUpdate) {
  return fetchJsonSWR("catalog", "./data/catalog.json", 5 * 60 * 1000, onUpdate);
}

export async function loadCategories(onUpdate) {
  return fetchJsonSWR("categories", "./data/categories.json", 30 * 60 * 1000, onUpdate);
}

export async function loadProductById(productId, onUpdate) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(productId || ""))) {
    throw new Error("Invalid product ID.");
  }
  const safeId = encodeURIComponent(productId);
  return fetchJsonSWR(`product:${safeId}`, `./data/products/${safeId}.json`, 5 * 60 * 1000, onUpdate);
}

export function computeProductTrendingScore(product = {}) {
  if (typeof product.trendingScore === "number") return product.trendingScore;
  const pushedMs = Date.parse(product.pushedAt || product.publishedAt || "");
  const ageDays = Number.isFinite(pushedMs) ? Math.max(0, (Date.now() - pushedMs) / 86400000) : 999;
  const recencyBoost = ageDays <= 7 ? 20 : (ageDays <= 30 ? 8 : 0);
  const velocityScore = Math.max(0, Number(product.starDelta7d) || 0) * 3;
  const dlScore = Math.log10(Math.max(0, Number(product.releaseDownloads) || 0) + 1) * 5;
  const starBase = Math.log10(Math.max(0, Number(product.stars) || 0) + 1) * 4;
  return velocityScore + dlScore + starBase + recencyBoost;
}

export function sortTrendingProducts(products = []) {
  return [...products].sort((a, b) => {
    const scoreDiff = computeProductTrendingScore(b) - computeProductTrendingScore(a);
    if (scoreDiff !== 0) return scoreDiff;
    return (b.stars || 0) - (a.stars || 0);
  });
}

export function renderProductCard(product) {
  const platforms = (product.platforms || [])
    .map((p) => `<span class="badge badge-cyan">${escapeHtml(p)}</span>`)
    .join("");

  const verifiedBadge = product.verifiedOwner
    ? `<span class="badge badge-green">VERIFIED_OWNER</span>`
    : `<span class="badge">COMMUNITY</span>`;

  const risingBadge = product.starDelta7d > 0
    ? `<span class="badge badge-pink">+${escapeHtml(product.starDelta7d)} &#9733; / 7D</span>`
    : (product.showRisingBadge ? `<span class="badge badge-pink">RISING</span>` : "");

  const fallbackIcon = `https://avatars.githubusercontent.com/${encodeURIComponent(product.repoOwner || "github")}?size=120`;
  const iconUrl = safeUrl(product.iconUrl || fallbackIcon);

  return `
    <article class="product-card crosshair-box">
      <div>
        <div class="product-card-head">
          <img class="product-icon" width="52" height="52" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(product.displayName)} icon" loading="lazy" decoding="async" />
          <div>
            <h3 class="product-title">${escapeHtml(product.displayName)}</h3>
            <span class="tech-label">${escapeHtml(product.repoOwner)}/${escapeHtml(product.repoName)}</span>
          </div>
        </div>
        <p class="product-tagline" style="margin-top: 12px;">${escapeHtml(product.tagline)}</p>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top: 12px;">
          ${verifiedBadge}
          ${risingBadge}
          ${platforms}
        </div>
      </div>
      <div class="product-meta-row">
        <span>${escapeHtml(product.assetName || "Release")} · ${escapeHtml(product.version || "latest")}</span>
        <a class="btn btn-sm btn-primary" href="./product.html?id=${encodeURIComponent(product.id)}">Inspect</a>
      </div>
    </article>
  `;
}

export function renderMenuItemRow(product) {
  const fallbackIcon = `https://avatars.githubusercontent.com/${encodeURIComponent(product.repoOwner || "github")}?size=120`;
  const iconUrl = safeUrl(product.iconUrl || fallbackIcon);
  return `
    <div class="menu-item">
      <img class="product-icon" width="44" height="44" style="width:44px;height:44px;" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(product.displayName)} icon" loading="lazy" decoding="async" />
      <div>
        <strong style="font-family:var(--font-display); font-size:1.05rem;">${escapeHtml(product.displayName)}</strong>
        <div class="tech-label">${escapeHtml(product.repoOwner)}/${escapeHtml(product.repoName)} · ${escapeHtml(product.assetName)}</div>
      </div>
      <div class="menu-item-leader" aria-hidden="true"></div>
      <span class="badge badge-cyan">${escapeHtml(product.version || "latest")}</span>
      <a class="btn btn-sm btn-primary" href="./product.html?id=${encodeURIComponent(product.id)}">GET_BUILD</a>
    </div>
  `;
}
