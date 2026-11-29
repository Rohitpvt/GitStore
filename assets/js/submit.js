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
  const repoRes = await fetch(base);
  if (!repoRes.ok) {
    throw new Error(`Repository ${owner}/${repo} not found or private (${repoRes.status})`);
  }
  const repoData = await repoRes.json();
  const branch = repoData.default_branch || "main";

  const [relRes, contentsRes] = await Promise.all([
    fetch(`${base}/releases?per_page=5`).catch(() => null),
    fetch(`${base}/contents?ref=${encodeURIComponent(branch)}`).catch(() => null)
  ]);

  const releases = relRes && relRes.ok ? await relRes.json() : [];
  const rootFiles = contentsRes && contentsRes.ok ? await contentsRes.json() : [];
  const fileNames = Array.isArray(rootFiles) ? rootFiles.map((f) => f.name) : [];

  const hasSkillMd = fileNames.find((n) => n.toLowerCase() === "skill.md");
  const hasPluginManifest = fileNames.find((n) => ["plugin.json", "manifest.json"].includes(n.toLowerCase()));
  const readmeName = fileNames.find((n) => n.toLowerCase() === "readme.md") || hasSkillMd;

  let readmeText = "";
  if (readmeName) {
    try {
      const rawRes = await fetch(`https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodeURIComponent(readmeName)}`);
      if (rawRes.ok) readmeText = await rawRes.text();
    } catch {}
  }

  return { repoData, releases, fileNames, hasSkillMd, hasPluginManifest, readmeText };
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

export async function enqueueSubmission(user, payload) {
  const { githubId } = getGithubProviderInfo(user);
  const counterRef = doc(db, "system_config", "queue_counter");
  const subRef = doc(collection(db, "submissions"));

  const queueNumber = await runTransaction(db, async (tx) => {
    const counterSnap = await tx.get(counterRef);
    const nextNumber = counterSnap.exists() ? (counterSnap.data().lastNumber || 0) + 1 : 1;

    if (counterSnap.exists()) {
      tx.update(counterRef, { lastNumber: nextNumber });
    } else {
      tx.set(counterRef, { lastNumber: nextNumber });
    }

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
  const counterRef = doc(db, "system_config", "queue_counter");
  const subRef = doc(db, "submissions", submissionId);

  const queueNumber = await runTransaction(db, async (tx) => {
    const [counterSnap, subSnap] = await Promise.all([tx.get(counterRef), tx.get(subRef)]);
    if (!subSnap.exists()) throw new Error("Submission not found.");
    const existing = subSnap.data();
    if (existing.developerUid !== user.uid) throw new Error("You can only edit your own submissions.");
    if (!["published", "rejected"].includes(existing.status)) {
      throw new Error("Only published or rejected submissions can be edited.");
    }

    const nextNumber = counterSnap.exists() ? (counterSnap.data().lastNumber || 0) + 1 : 1;
    if (counterSnap.exists()) {
      tx.update(counterRef, { lastNumber: nextNumber });
    } else {
      tx.set(counterRef, { lastNumber: nextNumber });
    }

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
  const counterRef = doc(db, "system_config", "queue_counter");

  if (item.id) {
    const subRef = doc(db, "submissions", item.id);
    const queueNumber = await runTransaction(db, async (tx) => {
      const [counterSnap, subSnap] = await Promise.all([tx.get(counterRef), tx.get(subRef)]);
      if (!subSnap.exists()) throw new Error("Submission not found.");
      const nextNumber = counterSnap.exists() ? (counterSnap.data().lastNumber || 0) + 1 : 1;
      if (counterSnap.exists()) {
        tx.update(counterRef, { lastNumber: nextNumber });
      } else {
        tx.set(counterRef, { lastNumber: nextNumber });
      }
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
    const counterSnap = await tx.get(counterRef);
    const nextNumber = counterSnap.exists() ? (counterSnap.data().lastNumber || 0) + 1 : 1;
    if (counterSnap.exists()) {
      tx.update(counterRef, { lastNumber: nextNumber });
    } else {
      tx.set(counterRef, { lastNumber: nextNumber });
    }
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
