import {
  doc,
  getDoc,
  deleteDoc,
  collection,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { getGithubProviderInfo } from "./auth.js";

export function parseGitHubRepoUrl(rawUrl) {
  const cleaned = rawUrl.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const match = cleaned.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/i);
  if (!match) {
    throw new Error("Enter a valid GitHub repository URL, e.g. https://github.com/Rohitpvt/Cocoa-Notch");
  }
  return {
    owner: match[1],
    repo: match[2],
    canonicalUrl: `https://github.com/${match[1]}/${match[2]}`
  };
}

export async function fetchRepoAndReleases(owner, repo) {
  const base = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const rawBase = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const repoRes = await fetch(base).catch(() => null);

  if (repoRes && repoRes.ok) {
    const repoData = await repoRes.json();
    const branch = repoData.default_branch || "main";

    const [relRes, contentsRes, headReadmeRes] = await Promise.all([
      fetch(`${base}/releases?per_page=5`).catch(() => null),
      fetch(`${base}/contents?ref=${encodeURIComponent(branch)}`).catch(() => null),
      fetch(`${rawBase}/HEAD/README.md`).catch(() => null)
    ]);

    const releases = relRes && relRes.ok ? await relRes.json() : [];
    const rootFiles = contentsRes && contentsRes.ok ? await contentsRes.json() : [];
    const fileNames = Array.isArray(rootFiles) ? rootFiles.map((f) => f.name) : [];

    const hasSkillMd = fileNames.find((n) => n.toLowerCase() === "skill.md");
    const hasPluginManifest = fileNames.find((n) => ["plugin.json", "manifest.json"].includes(n.toLowerCase()));
    const readmeName = fileNames.find((n) => n.toLowerCase() === "readme.md") || hasSkillMd;

    let readmeText = "";
    if (readmeName === "README.md" && headReadmeRes && headReadmeRes.ok) {
      readmeText = await headReadmeRes.text();
    } else if (readmeName) {
      try {
        const rawRes = await fetch(`${rawBase}/${encodeURIComponent(branch)}/${encodeURIComponent(readmeName)}`);
        if (rawRes.ok) readmeText = await rawRes.text();
      } catch {}
    }

    return { repoData, releases, fileNames, hasSkillMd, hasPluginManifest, readmeText };
  }

  // Fallback to raw.githubusercontent.com when GitHub API is rate-limited (403/429)
  if (!repoRes || repoRes.status === 403 || repoRes.status === 429) {
    const [readmeRes, readmeLowerRes, skillRes, pluginRes, claudePluginRes, pkgRes] = await Promise.all([
      fetch(`${rawBase}/HEAD/README.md`).catch(() => null),
      fetch(`${rawBase}/HEAD/readme.md`).catch(() => null),
      fetch(`${rawBase}/HEAD/SKILL.md`).catch(() => null),
      fetch(`${rawBase}/HEAD/plugin.json`).catch(() => null),
      fetch(`${rawBase}/HEAD/.claude-plugin/plugin.json`).catch(() => null),
      fetch(`${rawBase}/HEAD/package.json`).catch(() => null)
    ]);

    if (
      !readmeRes?.ok &&
      !readmeLowerRes?.ok &&
      !skillRes?.ok &&
      !pluginRes?.ok &&
      !claudePluginRes?.ok &&
      !pkgRes?.ok
    ) {
      throw new Error(`Repository ${owner}/${repo} not found or private (404)`);
    }

    const readmeText = readmeRes?.ok
      ? await readmeRes.text()
      : (readmeLowerRes?.ok ? await readmeLowerRes.text() : (skillRes?.ok ? await skillRes.text() : ""));
    const hasSkillMd = skillRes?.ok ? "SKILL.md" : undefined;
    const hasPluginManifest = pluginRes?.ok ? "plugin.json" : undefined;
    const fileNames = claudePluginRes?.ok ? [".claude-plugin"] : [];
    const lowerName = repo.toLowerCase();
    const topics = /skill|agent|humanizer|hallmark|unslop/.test(lowerName)
      ? ["agent-skill"]
      : (/plugin|mcp|context7|gravitas|ponytail|rea|scrapling|understand-anything|canva|devtools/.test(lowerName) ? ["plugin"] : []);

    return {
      repoData: {
        name: repo,
        default_branch: "main",
        description: "",
        topics,
        owner: {
          login: owner,
          avatar_url: `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?size=160`
        }
      },
      releases: [],
      fileNames,
      hasSkillMd,
      hasPluginManifest,
      readmeText
    };
  }

  throw new Error(`Repository ${owner}/${repo} not found or private (${repoRes.status})`);
}

export function extractMetadataFromMarkdown(md, owner, repo, branch) {
  if (!md) return { tagline: "", description: "", promoImages: [] };

  // Strip YAML frontmatter if present
  let body = md.replace(/^---\s*[\s\S]*?\s*---\s*/m, "");
  // Extract image URLs before stripping markdown syntax
  const imgMatches = [...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  const promoImages = imgMatches
    .filter((u) => !/shields\.io|badge|img\.shields/i.test(u))
    .map((u) => {
      if (/^https?:\/\//i.test(u)) return u;
      const cleanPath = u.replace(/^\.?\//, "");
      return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${cleanPath}`;
    })
    .slice(0, 6);

  // Extract first non-GitHub live app URL if homepage isn't set (ignoring badge/runtime/license links)
  const urlMatches = [...body.matchAll(/https?:\/\/[^\s)>"']+/g)].map((m) => m[0]);
  const ignorePattern = /github\.com|shields\.io|githubusercontent\.com|python\.org|nodejs\.org|npmjs\.com|pypi\.org|opensource\.org|creativecommons\.org|mit-license\.org|apache\.org|w3\.org/i;
  const liveUrl = urlMatches.find((u) => !ignorePattern.test(u)) || "";

  // Clean markdown into readable plain text
  const plainLines = body
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[\]\(([^)]+)\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^#+\s*/, "").replace(/^[-*>]\s+/, "").trim())
    .filter((l) => l.length > 15);

  const tagline = (plainLines[0] || "").slice(0, 140);
  const description = plainLines.slice(0, 8).join("\n\n").slice(0, 1500);

  return { tagline, description, promoImages, liveUrl };
}

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "app";
}

async function incrementQueueCounter(tx) {
  const counterRef = doc(db, "system_config", "queue_counter");
  const counterSnap = await tx.get(counterRef);
  const nextNumber = counterSnap.exists() ? (counterSnap.data().lastNumber || 0) + 1 : 1;
  if (counterSnap.exists()) {
    tx.update(counterRef, { lastNumber: nextNumber });
  } else {
    tx.set(counterRef, { lastNumber: nextNumber });
  }
  return nextNumber;
}

export async function enqueueSubmission(user, payload) {
  const { githubId } = getGithubProviderInfo(user);
  const subRef = doc(collection(db, "submissions"));

  const queueNumber = await runTransaction(db, async (tx) => {
    const nextNumber = await incrementQueueCounter(tx);

    tx.set(subRef, {
      id: subRef.id,
      queueNumber: nextNumber,
      developerUid: user.uid,
      submitterGithubId: githubId,
      repoUrl: payload.repoUrl,
      repoOwner: payload.repoOwner,
      repoName: payload.repoName,
      assetName: payload.assetName,
      releaseTag: payload.releaseTag || "latest",
      productData: payload.productData,
      status: "queued",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    return nextNumber;
  });

  return { id: subRef.id, queueNumber };
}

export async function getSubmissionById(submissionId) {
  const snap = await getDoc(doc(db, "submissions", submissionId));
  if (!snap.exists()) throw new Error("Submission not found.");
  return { id: snap.id, ...snap.data() };
}

export async function updateAndRequeueSubmission(user, submissionId, payload) {
  const subRef = doc(db, "submissions", submissionId);

  const queueNumber = await runTransaction(db, async (tx) => {
    const subSnap = await tx.get(subRef);
    if (!subSnap.exists()) throw new Error("Submission not found.");
    const existing = subSnap.data();
    if (existing.developerUid !== user.uid) throw new Error("You can only edit your own submissions.");
    if (!["published", "rejected"].includes(existing.status)) {
      throw new Error("Only published or rejected submissions can be edited.");
    }

    const nextNumber = await incrementQueueCounter(tx);

    tx.update(subRef, {
      queueNumber: nextNumber,
      repoUrl: payload.repoUrl,
      repoOwner: payload.repoOwner,
      repoName: payload.repoName,
      assetName: payload.assetName,
      releaseTag: payload.releaseTag || "latest",
      productData: payload.productData,
      status: "queued",
      rejectionReason: null,
      updatedAt: serverTimestamp()
    });

    return nextNumber;
  });

  return { id: submissionId, queueNumber };
}

export async function deleteRejectedSubmission(submissionId) {
  await deleteDoc(doc(db, "submissions", submissionId));
}

export async function queueProductRemoval(user, item) {
  const { githubId } = getGithubProviderInfo(user);

  if (item.id) {
    const subRef = doc(db, "submissions", item.id);
    const queueNumber = await runTransaction(db, async (tx) => {
      const subSnap = await tx.get(subRef);
      if (!subSnap.exists()) throw new Error("Submission not found.");
      const nextNumber = await incrementQueueCounter(tx);
      tx.update(subRef, {
        status: "removal_queued",
        queueNumber: nextNumber,
        publishedProductId: item.publishedProductId || subSnap.data().publishedProductId || null,
        updatedAt: serverTimestamp()
      });
      return nextNumber;
    });
    return { id: item.id, queueNumber };
  }

  const subRef = doc(collection(db, "submissions"));
  const queueNumber = await runTransaction(db, async (tx) => {
    const nextNumber = await incrementQueueCounter(tx);
    tx.set(subRef, {
      id: subRef.id,
      queueNumber: nextNumber,
      developerUid: user.uid,
      submitterGithubId: githubId,
      repoUrl: item.repoUrl || `https://github.com/${item.repoOwner}/${item.repoName}`,
      repoOwner: item.repoOwner,
      repoName: item.repoName,
      assetName: item.assetName,
      releaseTag: item.version || "latest",
      publishedProductId: item.publishedProductId || item.catalogId,
      productData: item.productData || { displayName: item.repoName },
      status: "removal_queued",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    return nextNumber;
  });
  return { id: subRef.id, queueNumber };
}

const SKIP_ASSET_RE = /(checksum|sha256|sha512|sha1|md5|sums|\.sig$|\.asc$|\.minisig$|\.pem$|\.sbom|\.spdx|\.intoto|\.jsonl?$|\.txt$|\.blockmap$)/i;
const VALID_BINARY_EXT_RE = /\.(exe|msi|msix|appx|dmg|pkg|apk|aab|ipa|appimage|deb|rpm|snap|flatpak|mcpb|vsix|crx|xpi|ipynb|uf2|hex|ino|stl|3mf|obj|step|stp|gltf|glb|blend|ttf|otf|woff|woff2|zip|tar\.gz|tgz|tar\.xz|txz|tar\.bz2|tbz2|7z|tar|gz|whl|jar|bin|wasm|iso|img|sh|ps1|py)$/i;

export function pickBestReleaseAsset(assets = []) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const candidates = assets.filter((a) => {
    const name = String(a?.name || "");
    return name && !SKIP_ASSET_RE.test(name) && VALID_BINARY_EXT_RE.test(name);
  });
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

export async function detectRepoSubmissionPayload(rawUrl) {
  const { owner, repo, canonicalUrl } = parseGitHubRepoUrl(rawUrl);
  const { repoData, releases, fileNames, hasSkillMd, hasPluginManifest, readmeText } = await fetchRepoAndReleases(owner, repo);
  const branch = repoData.default_branch || "main";
  const parsedMd = extractMetadataFromMarkdown(readmeText, owner, repo, branch);

  const assets = [];
  for (const rel of releases) {
    for (const asset of rel.assets || []) {
      assets.push({ tag: rel.tag_name, name: asset.name });
    }
  }

  let assetName = "source-archive.zip";
  let releaseTag = branch;
  let category = "web-template";
  let platforms = ["web"];

  const bestAsset = pickBestReleaseAsset(assets);
  const topicText = `${(repoData.topics || []).join(" ")} ${repo} ${repoData.description || ""}`.toLowerCase();

  if (bestAsset) {
    assetName = bestAsset.name;
    releaseTag = bestAsset.tag;
    const lower = assetName.toLowerCase();
    if (lower.endsWith(".apk") || lower.endsWith(".aab")) {
      category = "android-apk";
      platforms = ["android"];
    } else if (lower.endsWith(".ipa")) {
      category = "android-apk";
      platforms = ["ios"];
    } else if (lower.endsWith(".dmg") || lower.endsWith(".pkg")) {
      category = "desktop-app";
      platforms = ["macos"];
    } else if (lower.endsWith(".appimage") || lower.endsWith(".deb") || lower.endsWith(".rpm")) {
      category = "desktop-app";
      platforms = ["linux"];
    } else if (lower.endsWith(".crx") || lower.endsWith(".xpi")) {
      category = "browser-extension";
      platforms = ["browser"];
    } else if (lower.endsWith(".mcpb") || lower.endsWith(".vsix")) {
      category = "plugin";
      platforms = ["plugin"];
    } else if (lower.endsWith(".uf2") || lower.endsWith(".hex") || lower.endsWith(".ino")) {
      category = "iot-hardware";
      platforms = ["hardware"];
    } else if (/\.(stl|3mf|obj|step|stp|gltf|glb|blend|ttf|otf|woff2?)$/.test(lower)) {
      category = "design-3d";
      platforms = ["cross-platform"];
    } else if (lower.endsWith(".exe") || lower.endsWith(".msi") || lower.endsWith(".msix") || lower.endsWith(".appx")) {
      category = /\b(game|godot|unity|unreal|mod)\b/i.test(topicText) ? "games-mods" : "desktop-app";
      platforms = ["windows"];
    } else if (/\b(plugin|mcp)\b/i.test(topicText)) {
      category = "plugin";
      platforms = ["plugin"];
    } else if (/\b(skill|agent-skill)\b/i.test(topicText)) {
      category = "agent-skill";
      platforms = ["ai-agent"];
    } else if (/\b(cli|terminal|command-line)\b/i.test(topicText)) {
      category = "cli-tool";
      platforms = ["cli"];
    } else {
      category = "desktop-app";
      platforms = ["windows"];
    }
  } else if (hasSkillMd || fileNames.some((n) => n.toLowerCase() === "skills") || /\b(skill|agent-skill|claude-skill)\b/i.test(topicText)) {
    category = "agent-skill";
    platforms = ["ai-agent"];
    assetName = hasSkillMd || "source-archive.zip";
  } else if (hasPluginManifest || fileNames.some((n) => [".claude-plugin", ".gemini"].includes(n.toLowerCase())) || /\b(mcp|plugin|vscode-extension)\b/i.test(topicText)) {
    category = "plugin";
    platforms = ["plugin"];
    assetName = hasPluginManifest || "source-archive.zip";
  } else if (/\b(chrome-extension|firefox-addon|browser-extension|userscript)\b/i.test(topicText) || fileNames.some((n) => n.toLowerCase() === "manifest.json")) {
    category = "browser-extension";
    platforms = ["browser"];
    assetName = "source-archive.zip";
  } else if (/\b(discord-bot|telegram-bot|whatsapp-bot|twitter-bot|reddit-bot|chatbot|bot)\b/i.test(topicText)) {
    category = "bots-automation";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(llm|machine-learning|deep-learning|pytorch|tensorflow|jupyter|ipynb|stable-diffusion|rag|ai)\b/i.test(topicText) || fileNames.some((n) => n.toLowerCase().endsWith(".ipynb"))) {
    category = "ai-ml";
    platforms = ["ai-agent"];
    assetName = "source-archive.zip";
  } else if (/\b(game|godot|unity|unreal|shader|gamedev|gamemod)\b/i.test(topicText)) {
    category = "games-mods";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(arduino|raspberry-pi|esp32|iot|robotics|firmware|microcontroller)\b/i.test(topicText)) {
    category = "iot-hardware";
    platforms = ["hardware"];
    assetName = "source-archive.zip";
  } else if (/\b(awesome|roadmap|interview|study-guide|cheatsheet|curated)\b/i.test(topicText)) {
    category = "study-guides";
    platforms = ["web"];
    assetName = "README.md";
  } else if (/\b(3d-print|stl|cad|keyboard|keycaps|font|typeface|blender)\b/i.test(topicText)) {
    category = "design-3d";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(theme|colorscheme|vscode-theme|icon-pack|ui-kit|components)\b/i.test(topicText)) {
    category = "themes-ui";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(api|backend|microservice|fastapi|express|nestjs|graphql|rest-api)\b/i.test(topicText)) {
    category = "api-backend";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(library|framework|sdk|package|npm|pypi|crate|toolkit)\b/i.test(topicText)) {
    category = "library-package";
    platforms = ["cross-platform"];
    assetName = "source-archive.zip";
  } else if (/\b(cli|terminal|script|automation)\b/i.test(topicText)) {
    category = "cli-tool";
    platforms = ["cli"];
    assetName = "source-archive.zip";
  } else {
    const ghPagesUrl = repoData.has_pages ? `https://${owner.toLowerCase()}.github.io/${repo}/` : "";
    const liveWebUrl = (repoData.homepage || "").trim() || ghPagesUrl || parsedMd.liveUrl || "";
    assetName = liveWebUrl || "source-archive.zip";
  }

  const displayName = repoData.name || repo;
  const tagline = (repoData.description || parsedMd.tagline || `${displayName} on GitHub`).slice(0, 140);
  const releaseNotes = releases[0]?.body ? releases[0].body.trim() : "";
  const description = parsedMd.description || releaseNotes || repoData.description || tagline;

  return {
    owner,
    repo,
    branch,
    assets,
    payload: {
      repoUrl: canonicalUrl,
      repoOwner: owner,
      repoName: repo,
      assetName,
      releaseTag,
      productData: {
        displayName,
        slug: slugify(displayName),
        tagline,
        description,
        category,
        platforms,
        iconUrl: repoData.owner?.avatar_url || "",
        promoImages: parsedMd.promoImages
      }
    }
  };
}
