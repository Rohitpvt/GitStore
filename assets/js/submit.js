import {
  doc,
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
  const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
  if (!repoRes.ok) {
    throw new Error(`Repository ${owner}/${repo} not found or private (${repoRes.status})`);
  }
  const repoData = await repoRes.json();

  const relRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=5`);
  const releases = relRes.ok ? await relRes.json() : [];

  return { repoData, releases };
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
