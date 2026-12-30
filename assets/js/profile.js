import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  setDoc,
  deleteDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { db } from "./firebase-config.js";
import { getGithubProviderInfo } from "./auth.js";

export async function loadUserProfile(user) {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  const ghInfo = getGithubProviderInfo(user);

  if (!snap.exists()) {
    const initial = {
      uid: user.uid,
      githubId: ghInfo.githubId,
      githubUsername: ghInfo.githubUsername,
      displayName: user.displayName || ghInfo.githubUsername,
      avatarUrl: ghInfo.avatarUrl,
      bio: "",
      websiteUrl: "",
      preferredPlatform: "windows",
      role: "developer",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(userRef, initial);
    return initial;
  }

  return snap.data();
}

export async function saveUserProfile(user, updates) {
  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);
  const existingRole = snap.exists() ? (snap.data().role || "developer") : "developer";

  await setDoc(
    userRef,
    {
      uid: user.uid,
      role: existingRole,
      displayName: updates.displayName,
      bio: updates.bio,
      websiteUrl: updates.websiteUrl,
      preferredPlatform: updates.preferredPlatform,
      updatedAt: serverTimestamp()
    },
    { merge: true }
  );
}

export async function isBookmarked(uid, productId) {
  if (!uid || !productId || !db) return false;
  const snap = await getDoc(doc(db, "users", uid, "bookmarks", productId));
  return snap.exists();
}

export async function toggleBookmark(uid, product) {
  const ref = doc(db, "users", uid, "bookmarks", product.id);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await deleteDoc(ref);
    return false;
  }
  await setDoc(ref, {
    productId: product.id,
    displayName: product.displayName || product.repoName || "",
    repoOwner: product.repoOwner || "",
    repoName: product.repoName || "",
    assetName: product.assetName || "",
    category: product.category || "",
    iconUrl: product.iconUrl || "",
    savedAt: serverTimestamp()
  });
  return true;
}

export async function fetchBookmarks(uid) {
  if (!uid || !db) return [];
  const q = query(collection(db, "users", uid, "bookmarks"), limit(100));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function removeBookmark(uid, productId) {
  await deleteDoc(doc(db, "users", uid, "bookmarks", productId));
}

export async function deleteUserAccountData(user) {
  if (!user || !db) throw new Error("Not signed in.");
  let bookmarksDeleted = 0;
  let submissionsDeleted = 0;

  // 1. Delete all user bookmarks
  const bmSnap = await getDocs(collection(db, "users", user.uid, "bookmarks"));
  for (const d of bmSnap.docs) {
    await deleteDoc(d.ref);
    bookmarksDeleted += 1;
  }

  // 2. Delete non-published user submissions (published entries are managed via catalog removal queue)
  const subSnap = await getDocs(query(collection(db, "submissions"), where("developerUid", "==", user.uid)));
  for (const d of subSnap.docs) {
    const st = d.data()?.status;
    if (["queued", "needs_review", "approved_for_batch", "removal_queued", "rejected"].includes(st)) {
      await deleteDoc(d.ref);
      submissionsDeleted += 1;
    }
  }

  // 3. Delete user profile document
  await deleteDoc(doc(db, "users", user.uid));

  return { bookmarksDeleted, submissionsDeleted };
}
