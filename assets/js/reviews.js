import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  limit,
  setDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db, isFirebaseConfigured } from "./firebase-config.js";
import { getGithubProviderInfo } from "./auth.js";

export async function isVerifiedRegisteredUser(user) {
  if (!user || !isFirebaseConfigured() || !db) return false;
  const hasGithub = (user.providerData || []).some((p) => p.providerId === "github.com");
  if (!hasGithub) return false;
  const snap = await getDoc(doc(db, "users", user.uid));
  return snap.exists();
}

export async function fetchProductReviews(productId) {
  if (!isFirebaseConfigured() || !db) return [];
  const q = query(collection(db, "products", productId, "reviews"), limit(100));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
}

export async function postProductReview(user, { productId, parentId = null, rating = null, comment }) {
  if (!isFirebaseConfigured() || !db) {
    throw new Error("Firebase is not configured.");
  }
  const gh = getGithubProviderInfo(user);
  // Top-level reviews use user.uid as doc ID -> enforces 1 review per user per repo
  const ref = parentId
    ? doc(collection(db, "products", productId, "reviews"))
    : doc(db, "products", productId, "reviews", user.uid);
  const payload = {
    id: ref.id,
    productId,
    parentId,
    authorUid: user.uid,
    authorName: user.displayName || gh.githubUsername || "Developer",
    authorUsername: gh.githubUsername || "",
    authorAvatar: gh.avatarUrl || "",
    rating: parentId ? null : Number(rating),
    comment: comment.trim(),
    createdAtMs: Date.now(),
    createdAt: serverTimestamp()
  };
  await setDoc(ref, payload);
  return payload;
}

export async function deleteProductReview(productId, reviewId) {
  await deleteDoc(doc(db, "products", productId, "reviews", reviewId));
}
