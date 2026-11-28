import {
  doc,
  getDoc,
  setDoc,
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
