import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import admin from "firebase-admin";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data");
const PRODUCTS_DIR = path.join(DATA_DIR, "products");

const ALLOWED_EXTENSIONS = [".exe", ".apk", ".zip", ".dmg", ".msi", ".appimage", ".tar.gz", ".md", ".json"];

function getGitHubHeaders() {
  const headers = {
    "Accept": "application/vnd.github+json",
    "User-Agent": "GitStore-Batch-Processor/1.0"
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

function hasAllowedExtension(filename = "") {
  const lower = filename.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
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

function sanitizeSlug(raw, fallback = "app") {
  return String(raw || fallback)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "app";
}

async function extractAssetSha256(targetRelease, asset) {
  if (typeof asset?.digest === "string" && /^sha256:[a-f0-9]{64}$/i.test(asset.digest.trim())) {
    return asset.digest.trim().slice(7).toLowerCase();
  }

  const assets = Array.isArray(targetRelease?.assets) ? targetRelease.assets : [];
  const lowerAsset = String(asset?.name || "").toLowerCase();
  const checksumCandidates = [
    `${lowerAsset}.sha256`,
    `${lowerAsset}.sha256sum`,
    "sha256sums.txt",
    "checksums.txt",
    "sha256.txt"
  ];
  const checksumAsset = assets.find((a) => checksumCandidates.includes(String(a.name || "").toLowerCase()));
  if (checksumAsset?.browser_download_url && (checksumAsset.size || 0) <= 65536) {
    try {
      const res = await fetch(checksumAsset.browser_download_url, { headers: getGitHubHeaders() });
      if (res.ok) {
        const text = await res.text();
        const lines = text.split(/\r?\n/);
        const matchingLine = lines.find((l) => l.toLowerCase().includes(lowerAsset)) || lines[0] || "";
        const match = matchingLine.match(/\b([a-f0-9]{64})\b/i);
        if (match) return match[1].toLowerCase();
      }
    } catch {}
  }

  if (typeof targetRelease?.body === "string") {
    const lines = targetRelease.body.split(/\r?\n/);
    const matchingLine = lines.find((l) => {
      const low = l.toLowerCase();
      return (low.includes(lowerAsset) || low.includes("sha256")) && /\b[a-f0-9]{64}\b/i.test(l);
    });
    const match = matchingLine?.match(/\b([a-f0-9]{64})\b/i);
    if (match) return match[1].toLowerCase();
  }

  return null;
}

async function verifySubmission(sub) {
  const { repoOwner, repoName, assetName, releaseTag } = sub;
  if (!repoOwner || !repoName || !assetName) {
    throw new Error("Missing repository owner, name, or asset filename.");
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(repoOwner) || !/^[A-Za-z0-9_.-]+$/.test(repoName)) {
    throw new Error("Invalid repository owner or name.");
  }
  const isHttpUrl = /^https?:\/\//i.test(assetName);
  if (!isHttpUrl && sub.productData?.category !== "web-template" && !hasAllowedExtension(assetName)) {
    throw new Error(`Unsupported asset extension for "${assetName}". Allowed: ${ALLOWED_EXTENSIONS.join(", ")}`);
  }

  const repoData = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`);
  if (repoData.private) {
    throw new Error("Private repositories are not supported.");
  }

  // Skill-based repos (e.g. SKILL.md) can publish directly from default branch without a binary Release
  if (sub.productData?.category === "agent-skill" && assetName.toLowerCase().endsWith(".md")) {
    const branch = repoData.default_branch || "main";
    await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/contents/${encodeURIComponent(assetName)}?ref=${encodeURIComponent(branch)}`);
    return {
      repoData,
      releaseTag: branch,
      downloadUrl: `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`,
      assetSizeBytes: null
    };
  }

  // Web apps / templates or any direct live URL publish without requiring a binary Release
  if (isHttpUrl || sub.productData?.category === "web-template") {
    const branch = repoData.default_branch || "main";
    return {
      repoData,
      releaseTag: branch,
      downloadUrl: isHttpUrl ? assetName : (repoData.homepage || `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`),
      assetSizeBytes: null
    };
  }

  // Plugin-based repos (plugin.json / manifest.json / source archive) publish directly from default branch
  if (sub.productData?.category === "plugin" && (assetName.toLowerCase().endsWith(".json") || assetName === "source-archive.zip")) {
    const branch = repoData.default_branch || "main";
    if (assetName.toLowerCase().endsWith(".json")) {
      await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/contents/${encodeURIComponent(assetName)}?ref=${encodeURIComponent(branch)}`);
    }
    return {
      repoData,
      releaseTag: branch,
      downloadUrl: `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`,
      assetSizeBytes: null
    };
  }

  const releases = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/releases?per_page=10`);
  if (!Array.isArray(releases) || releases.length === 0) {
    throw new Error("No GitHub Releases found in this repository.");
  }

  const targetRelease = releaseTag && releaseTag !== "latest"
    ? releases.find((r) => r.tag_name === releaseTag) || releases[0]
    : releases[0];

  const asset = (targetRelease.assets || []).find((a) => a.name === assetName);
  if (!asset) {
    throw new Error(`Asset "${assetName}" not found in release "${targetRelease.tag_name}".`);
  }

  const sha256 = await extractAssetSha256(targetRelease, asset);
  const releaseNotes = typeof targetRelease.body === "string"
    ? targetRelease.body.trim().slice(0, 4000)
    : "";

  return {
    repoData,
    releaseTag: targetRelease.tag_name,
    downloadUrl: asset.browser_download_url,
    assetSizeBytes: asset.size,
    sha256,
    releaseNotes
  };
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function main() {
  const rawCreds = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawCreds) {
    console.log("FIREBASE_SERVICE_ACCOUNT not set; skipping Firestore batch processing.");
    return;
  }

  const serviceAccount = JSON.parse(rawCreds);
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });

  const db = admin.firestore();
  const [snap, featuredSnap] = await Promise.all([
    db
      .collection("submissions")
      .where("status", "in", ["queued", "approved_for_batch", "removal_queued"])
      .limit(50)
      .get(),
    db.collection("featured_overrides").limit(100).get()
  ]);

  const featuredOverrides = new Map(
    featuredSnap.docs.map((d) => [d.id, Boolean(d.data().featured)])
  );

  await fs.mkdir(PRODUCTS_DIR, { recursive: true });
  const catalogPath = path.join(DATA_DIR, "catalog.json");
  const categoriesPath = path.join(DATA_DIR, "categories.json");

  const catalog = await readJsonFile(catalogPath, {
    generatedAt: new Date().toISOString(),
    batchNumber: 0,
    totalProducts: 0,
    products: []
  });

  const hasFeaturedDiff = catalog.products.some(
    (p) => featuredOverrides.has(p.id) && Boolean(p.featured) !== featuredOverrides.get(p.id)
  );

  if (snap.empty && !hasFeaturedDiff) {
    console.log("Queue is empty. Nothing to process in this 20-minute batch.");
    return;
  }

  const orderedDocs = [...snap.docs]
    .sort((a, b) => (a.data().queueNumber || 0) - (b.data().queueNumber || 0))
    .slice(0, 50);

  let publishedCount = 0;
  const nowIso = new Date().toISOString();

  for (const docSnap of orderedDocs) {
    const sub = docSnap.data();
    const docRef = docSnap.ref;
    console.log(`Processing queue #${sub.queueNumber}: ${sub.repoOwner}/${sub.repoName} (${sub.assetName})`);

    try {
      if (sub.status === "removal_queued") {
        if (!/^[A-Za-z0-9_.-]+$/.test(sub.repoOwner || "") || !/^[A-Za-z0-9_.-]+$/.test(sub.repoName || "")) {
          throw new Error("Invalid repository owner or name.");
        }
        const repoData = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(sub.repoOwner)}/${encodeURIComponent(sub.repoName)}`);
        const isRepoOwner =
          sub.submitterGithubId &&
          String(sub.submitterGithubId) === String(repoData.owner?.id);
        if (!isRepoOwner) {
          throw new Error("Only the repository owner can remove a published listing.");
        }
        const targetId = sub.publishedProductId || `prod-${repoData.id}-${sanitizeSlug(sub.productData?.slug, sub.repoName)}`;
        const prevLen = catalog.products.length;
        catalog.products = catalog.products.filter((p) => p.id !== targetId);
        const detailPath = path.resolve(PRODUCTS_DIR, `${targetId}.json`);
        if (detailPath.startsWith(PRODUCTS_DIR + path.sep)) {
          await fs.unlink(detailPath).catch(() => {});
        }
        if (catalog.products.length !== prevLen) publishedCount += 1;
        await docRef.update({
          status: "removed",
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`-> Removed #${sub.queueNumber} (${targetId}) from catalog.`);
        continue;
      }

      const verified = await verifySubmission(sub);
      const isRepoOwner =
        sub.submitterGithubId &&
        String(sub.submitterGithubId) === String(verified.repoData.owner?.id);

      if (sub.status !== "approved_for_batch" && !isRepoOwner) {
        await docRef.update({
          status: "needs_review",
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
        console.log(`-> Routed #${sub.queueNumber} to needs_review (third-party submitter).`);
        continue;
      }

      const slug = sanitizeSlug(sub.productData?.slug, sub.repoName);
      const productId = `prod-${verified.repoData.id}-${slug}`;
      const canonicalRepoUrl = `https://github.com/${sub.repoOwner}/${sub.repoName}`;
      const safeDownloadUrl = safeHttpsUrl(verified.downloadUrl, canonicalRepoUrl);
      const safeIconUrl = safeHttpsUrl(sub.productData?.iconUrl, verified.repoData.owner?.avatar_url || "");
      const safePromoImages = Array.isArray(sub.productData?.promoImages)
        ? sub.productData.promoImages.map((u) => safeHttpsUrl(u)).filter(Boolean).slice(0, 8)
        : [];
      const productSummary = {
        id: productId,
        slug,
        displayName: String(sub.productData?.displayName || sub.repoName).slice(0, 120),
        tagline: String(sub.productData?.tagline || "").slice(0, 180),
        category: sub.productData?.category || "desktop-app",
        platforms: Array.isArray(sub.productData?.platforms) ? sub.productData.platforms : ["windows"],
        version: verified.releaseTag,
        assetName: sub.assetName,
        repoOwner: sub.repoOwner,
        repoName: sub.repoName,
        repoUrl: canonicalRepoUrl,
        downloadUrl: safeDownloadUrl,
        iconUrl: safeIconUrl,
        featured: featuredOverrides.get(productId) ?? false,
        verifiedOwner: isRepoOwner,
        stars: verified.repoData.stargazers_count ?? 0,
        pushedAt: verified.repoData.pushed_at || nowIso,
        topics: Array.isArray(verified.repoData.topics) ? verified.repoData.topics.slice(0, 8) : [],
        publishedAt: nowIso
      };

      const productDetail = {
        ...productSummary,
        description: String(sub.productData?.description || productSummary.tagline).slice(0, 5000),
        assetSizeBytes: verified.assetSizeBytes,
        sha256: verified.sha256 || null,
        releaseNotes: verified.releaseNotes || "",
        promoImages: safePromoImages
      };

      const outPath = path.resolve(PRODUCTS_DIR, `${productId}.json`);
      if (!outPath.startsWith(PRODUCTS_DIR + path.sep)) {
        throw new Error("Invalid product output path.");
      }

      await fs.writeFile(
        outPath,
        JSON.stringify(productDetail, null, 2) + "\n",
        "utf8"
      );

      const idx = catalog.products.findIndex((p) => p.id === productId);
      if (idx >= 0) {
        catalog.products[idx] = productSummary;
      } else {
        catalog.products.unshift(productSummary);
      }

      await docRef.update({
        status: "published",
        publishedProductId: productId,
        rejectionReason: null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      publishedCount += 1;
      console.log(`-> Published #${sub.queueNumber} as ${productId}`);
    } catch (err) {
      await docRef.update({
        status: "rejected",
        rejectionReason: err.message,
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
      });
      console.warn(`-> Rejected #${sub.queueNumber}: ${err.message}`);
    }
  }

  // Apply any admin featured_overrides to existing catalog products
  for (const p of catalog.products) {
    if (!featuredOverrides.has(p.id)) continue;
    const nextFeatured = featuredOverrides.get(p.id);
    if (Boolean(p.featured) === nextFeatured) continue;
    p.featured = nextFeatured;
    const detailPath = path.resolve(PRODUCTS_DIR, `${p.id}.json`);
    if (detailPath.startsWith(PRODUCTS_DIR + path.sep)) {
      const detail = await readJsonFile(detailPath, null);
      if (detail) {
        detail.featured = nextFeatured;
        await fs.writeFile(detailPath, JSON.stringify(detail, null, 2) + "\n", "utf8");
      }
    }
    publishedCount += 1;
    console.log(`-> Updated featured=${nextFeatured} on ${p.id}`);
  }

  if (publishedCount > 0) {
    catalog.generatedAt = nowIso;
    catalog.batchNumber = (catalog.batchNumber || 0) + 1;
    catalog.totalProducts = catalog.products.length;
    await fs.writeFile(catalogPath, JSON.stringify(catalog, null, 2) + "\n", "utf8");

    const catMap = new Map([
      ["desktop-app", "Desktop Apps"],
      ["android-apk", "Android APK"],
      ["cli-tool", "CLI Tools"],
      ["web-template", "Web Templates"],
      ["agent-skill", "Agent Skills"],
      ["plugin", "Plugins"]
    ]);
    const counts = Object.fromEntries([...catMap.keys()].map((k) => [k, 0]));
    for (const p of catalog.products) {
      if (counts[p.category] !== undefined) counts[p.category] += 1;
    }
    const categoriesJson = {
      generatedAt: nowIso,
      categories: [
        { id: "all", label: "All Drops", count: catalog.products.length },
        ...[...catMap.entries()].map(([id, label]) => ({ id, label, count: counts[id] }))
      ]
    };
    await fs.writeFile(categoriesPath, JSON.stringify(categoriesJson, null, 2) + "\n", "utf8");
  }

  await db.doc("system_config/queue_counter").set(
    {
      lastBatchRunAt: admin.firestore.FieldValue.serverTimestamp(),
      lastBatchCount: publishedCount
    },
    { merge: true }
  );

  console.log(`Batch complete. Published ${publishedCount} item(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
