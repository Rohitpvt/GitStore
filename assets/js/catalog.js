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
  const pageUrl = `${window.location.origin}${basePath}product.html?id=${encodeURIComponent(productId)}`;
  return `[![Available on GitStore](https://img.shields.io/badge/Available%20on-GitStore-00FF66?style=for-the-badge&logo=github&logoColor=white&labelColor=0A0A0D)](${pageUrl})`;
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

export async function fetchGitHubCached(cacheKey, apiPath, ttlMs = 10 * 60 * 1000) {
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts < ttlMs) return parsed.data;
    }
  } catch {}

  try {
    const res = await fetch(`https://api.github.com/${apiPath}`);
    if (!res.ok) return null;
    const data = await res.json();
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
    } catch {}
    return data;
  } catch {
    return null;
  }
}

export async function loadCatalog() {
  const res = await fetch("./data/catalog.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load catalog (${res.status})`);
  return res.json();
}

export async function loadCategories() {
  const res = await fetch("./data/categories.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load categories (${res.status})`);
  return res.json();
}

export async function loadProductById(productId) {
  if (!/^[A-Za-z0-9_-]+$/.test(String(productId || ""))) {
    throw new Error("Invalid product ID.");
  }
  const safeId = encodeURIComponent(productId);
  const res = await fetch(`./data/products/${safeId}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Product not found (${res.status})`);
  return res.json();
}

export function renderProductCard(product) {
  const platforms = (product.platforms || [])
    .map((p) => `<span class="badge badge-cyan">${escapeHtml(p)}</span>`)
    .join("");

  const verifiedBadge = product.verifiedOwner
    ? `<span class="badge badge-green">VERIFIED_OWNER</span>`
    : `<span class="badge">COMMUNITY</span>`;

  const fallbackIcon = `https://avatars.githubusercontent.com/${encodeURIComponent(product.repoOwner || "github")}?size=120`;
  const iconUrl = safeUrl(product.iconUrl || fallbackIcon);

  return `
    <article class="product-card crosshair-box">
      <div>
        <div class="product-card-head">
          <img class="product-icon" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(product.displayName)} icon" loading="lazy" />
          <div>
            <h3 class="product-title">${escapeHtml(product.displayName)}</h3>
            <span class="tech-label">${escapeHtml(product.repoOwner)}/${escapeHtml(product.repoName)}</span>
          </div>
        </div>
        <p class="product-tagline" style="margin-top: 12px;">${escapeHtml(product.tagline)}</p>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top: 12px;">
          ${verifiedBadge}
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
      <img class="product-icon" style="width:44px;height:44px;" src="${escapeHtml(iconUrl)}" alt="${escapeHtml(product.displayName)} icon" loading="lazy" />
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
