import fs from "node:fs/promises";
import path from "node:path";
import admin from "firebase-admin";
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

const STORE_OWNER_GITHUB_ID = "78869336";

const ALLOWED_EXTENSIONS = [
  // Mobile & Desktop Executables & Installers
  ".exe", ".msi", ".msix", ".appx",
  ".dmg", ".pkg",
  ".apk", ".aab", ".ipa",
  ".appimage", ".deb", ".rpm", ".snap", ".flatpak",
  // Compressed Archives & Packages
  ".zip", ".tar.gz", ".tgz", ".tar.xz", ".txz", ".tar.bz2", ".tbz2", ".7z", ".tar", ".gz",
  // AI, Bots, Plugins & Browser Extension Bundles
  ".mcpb", ".vsix", ".crx", ".xpi", ".ipynb",
  // Hardware, 3D Models, Fonts & Runtimes
  ".uf2", ".hex", ".ino",
  ".stl", ".3mf", ".obj", ".step", ".stp", ".gltf", ".glb", ".blend",
  ".ttf", ".otf", ".woff", ".woff2",
  ".whl", ".jar", ".bin", ".wasm", ".iso", ".img",
  ".sh", ".ps1", ".py",
  ".md", ".json", ".toml", ".yaml", ".yml"
];

const SKIP_ASSET_RE = /(checksum|sha256|sha512|sha1|md5|sums|\.sig$|\.asc$|\.minisig$|\.pem$|\.sbom|\.spdx|\.intoto|\.jsonl?$|\.txt$|\.blockmap$)/i;

function hasAllowedExtension(filename = "") {
  const lower = filename.toLowerCase();
  return !SKIP_ASSET_RE.test(lower) && ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function pickBestReleaseAsset(assets = []) {
  const candidates = (assets || []).filter((a) => hasAllowedExtension(a?.name || ""));
  if (candidates.length === 0) return null;
  const scoreAsset = (name) => {
    const lower = name.toLowerCase();
    let score = 0;
    if (/\.(exe|msi|msix|appx)$/.test(lower)) score += 100;
    else if (/\.(apk|aab)$/.test(lower)) score += 95;
    else if (/\.(dmg|pkg)$/.test(lower)) score += 90;
    else if (/\.(appimage|deb|rpm)$/.test(lower)) score += 85;
    else if (/\.(mcpb|vsix|crx|xpi)$/.test(lower)) score += 80;
    else if (lower.endsWith(".zip")) score += 70;
    else if (/\.(tar\.gz|tgz|tar\.xz|txz)$/.test(lower)) score += 60;
    else score += 40;
    if (/(x86_64|amd64|x64|win64|windows|universal)/i.test(lower)) score += 10;
    if (/(debug|symbols|source|src|musl)/i.test(lower)) score -= 10;
    return score;
  };
  return [...candidates].sort((a, b) => scoreAsset(b.name) - scoreAsset(a.name))[0];
}

function sanitizeSlug(raw, fallback = "app") {
  return String(raw || fallback)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "app";
}

async function verifySubmission(sub) {
  const { repoOwner, repoName, assetName, releaseTag } = sub;
  if (!repoOwner || !repoName || !assetName) {
    throw new Error("Missing repository owner, name, or asset filename.");
  }
  if (!isValidRepoPart(repoOwner) || !isValidRepoPart(repoName)) {
    throw new Error("Invalid repository owner or name.");
  }
  const isHttpUrl = /^https?:\/\//i.test(assetName);
  const needsAssetAutoHeal = !isHttpUrl && sub.productData?.category !== "web-template" && !hasAllowedExtension(assetName);

  const repoData = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}`);
  if (repoData.private) {
    throw new Error("Private repositories are not supported.");
  }

  // Source-archive, skill, plugin, template, library, AI/ML, bot, IoT, guide, and 3D/design repos can publish directly from default branch
  const lowerAsset = assetName.toLowerCase();
  const isSourceManifest = /\.(md|json|ipynb|toml|ya?ml)$/.test(lowerAsset);
  if (
    assetName === "source-archive.zip" ||
    (isSourceManifest && sub.productData?.category !== "desktop-app" && sub.productData?.category !== "android-apk")
  ) {
    const branch = repoData.default_branch || "main";
    if (isSourceManifest) {
      // Best-effort check at root; skill/plugin/guide files may live in subdirectories
      await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/contents/${encodeURIComponent(assetName)}?ref=${encodeURIComponent(branch)}`).catch(() => null);
    }
    return {
      repoData,
      resolvedAssetName: assetName,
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
      resolvedAssetName: assetName,
      releaseTag: branch,
      downloadUrl: isHttpUrl ? assetName : (repoData.homepage || `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`),
      assetSizeBytes: null
    };
  }

  const releases = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(repoOwner)}/${encodeURIComponent(repoName)}/releases?per_page=10`);
  if (!Array.isArray(releases) || releases.length === 0) {
    if (needsAssetAutoHeal) {
      const branch = repoData.default_branch || "main";
      return {
        repoData,
        resolvedAssetName: "source-archive.zip",
        releaseTag: branch,
        downloadUrl: `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`,
        assetSizeBytes: null
      };
    }
    throw new Error("No GitHub Releases found in this repository.");
  }

  const targetRelease = releaseTag && releaseTag !== "latest"
    ? releases.find((r) => r.tag_name === releaseTag) || releases[0]
    : releases[0];

  let asset = needsAssetAutoHeal
    ? pickBestReleaseAsset(targetRelease.assets)
    : (targetRelease.assets || []).find((a) => a.name === assetName);

  if (!asset && needsAssetAutoHeal) {
    const branch = repoData.default_branch || "main";
    return {
      repoData,
      resolvedAssetName: "source-archive.zip",
      releaseTag: branch,
      downloadUrl: `https://github.com/${repoOwner}/${repoName}/archive/refs/heads/${branch}.zip`,
      assetSizeBytes: null
    };
  }

  if (!asset) {
    throw new Error(`Asset "${assetName}" not found in release "${targetRelease.tag_name}".`);
  }

  const sha256 = await extractAssetSha256(targetRelease, asset);
  const releaseNotes = typeof targetRelease.body === "string"
    ? targetRelease.body.trim().slice(0, 4000)
    : "";

  return {
    repoData,
    resolvedAssetName: asset.name,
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

async function isStoreOwnerOrAdmin(db, sub, adminCache) {
  if (sub?.submitterGithubId && String(sub.submitterGithubId) === STORE_OWNER_GITHUB_ID) {
    return true;
  }
  const uid = sub?.developerUid;
  if (!uid) return false;
  if (adminCache.has(uid)) return adminCache.get(uid);
  let isAdmin = false;
  try {
    const userSnap = await db.collection("users").doc(uid).get();
    isAdmin = userSnap.exists && userSnap.data()?.role === "admin";
  } catch {}
  adminCache.set(uid, isAdmin);
  return isAdmin;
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
  const adminCache = new Map();

  for (const docSnap of orderedDocs) {
    const sub = docSnap.data();
    const docRef = docSnap.ref;
    console.log(`Processing queue #${sub.queueNumber}: ${sub.repoOwner}/${sub.repoName} (${sub.assetName})`);

    try {
      const isStoreAdmin = await isStoreOwnerOrAdmin(db, sub, adminCache);

      if (sub.status === "removal_queued") {
        if (!/^[A-Za-z0-9_.-]+$/.test(sub.repoOwner || "") || !/^[A-Za-z0-9_.-]+$/.test(sub.repoName || "")) {
          throw new Error("Invalid repository owner or name.");
        }
        const repoData = await fetchJson(`https://api.github.com/repos/${encodeURIComponent(sub.repoOwner)}/${encodeURIComponent(sub.repoName)}`);
        const isRepoOwner =
          sub.submitterGithubId &&
          String(sub.submitterGithubId) === String(repoData.owner?.id);
        if (!isRepoOwner && !isStoreAdmin) {
          throw new Error("Only the repository owner or store admin can remove a published listing.");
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

      if (sub.status !== "approved_for_batch" && !isRepoOwner && !isStoreAdmin) {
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
        assetName: verified.resolvedAssetName || sub.assetName,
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
        forks: verified.repoData.forks_count ?? 0,
        language: verified.repoData.language || "N/A",
        license: verified.repoData.license?.spdx_id || "NONE",
        openIssues: verified.repoData.open_issues_count ?? 0,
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
      await writeProductBadge(productSummary);

      const idx = catalog.products.findIndex((p) => p.id === productId);
      if (idx >= 0) {
        catalog.products[idx] = productSummary;
      } else {
        catalog.products.unshift(productSummary);
      }

      await docRef.update({
        status: "published",
        publishedProductId: productId,
        assetName: productSummary.assetName,
        releaseTag: verified.releaseTag,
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
      ["desktop-app", "Desktop & Mobile Apps"],
      ["android-apk", "Android / Mobile"],
      ["games-mods", "Games & Mods"],
      ["api-backend", "APIs & Backends"],
      ["cli-tool", "CLI Tools & Scripts"],
      ["agent-skill", "Agent Skills"],
      ["ai-ml", "AI & ML Projects"],
      ["bots-automation", "Bots & Automation"],
      ["browser-extension", "Browser Extensions"],
      ["plugin", "Plugins & MCP"],
      ["library-package", "Libraries & Packages"],
      ["web-template", "Web Apps & Starters"],
      ["themes-ui", "Themes & UI Kits"],
      ["iot-hardware", "IoT & Hardware"],
      ["study-guides", "Guides & Lists"],
      ["design-3d", "3D Models & Design"]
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
    await writeCatalogFeeds(catalog);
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
