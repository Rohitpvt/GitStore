import {
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { auth, db, githubProvider, isFirebaseConfigured } from "./firebase-config.js";

export function getGithubProviderInfo(user) {
  const gh = (user?.providerData || []).find((p) => p.providerId === "github.com");
  const screenName = user?.reloadUserInfo?.screenName || null;
  return {
    githubId: gh?.uid ? String(gh.uid) : null,
    githubUsername: screenName || gh?.displayName || user?.displayName || "developer",
    avatarUrl: gh?.photoURL || user?.photoURL || ""
  };
}

export async function signInWithGitHub() {
  if (!isFirebaseConfigured() || !auth || !githubProvider) {
    throw new Error("Firebase is not configured yet. Update assets/js/firebase-config.js first.");
  }
  const result = await signInWithPopup(auth, githubProvider);
  const user = result.user;
  const info = getGithubProviderInfo(user);

  const userRef = doc(db, "users", user.uid);
  const snap = await getDoc(userRef);

  if (!snap.exists()) {
    await setDoc(userRef, {
      uid: user.uid,
      githubId: info.githubId,
      githubUsername: info.githubUsername,
      displayName: user.displayName || info.githubUsername,
      avatarUrl: info.avatarUrl,
      role: "developer",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
  } else {
    await setDoc(
      userRef,
      {
        uid: user.uid,
        githubId: info.githubId,
        avatarUrl: info.avatarUrl,
        role: snap.data().role || "developer",
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  }

  return user;
}

export async function logoutUser() {
  if (!auth) return;
  await signOut(auth);
}

export function watchAuth(callback) {
  if (!isFirebaseConfigured() || !auth) {
    callback(null, false);
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => callback(user, true));
}

export function syncNavAuth() {
  watchAuth((user) => {
    document.querySelectorAll("[data-auth-guest]").forEach((el) => {
      el.style.display = user ? "none" : "";
    });
    document.querySelectorAll("[data-auth-user]").forEach((el) => {
      el.style.display = user ? "inline-flex" : "none";
    });
  });
}
