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

export const STORE_OWNER_GITHUB_ID = "78869336";

export function isStoreOwnerUser(user) {
  return (user?.providerData || []).some(
    (p) => p.providerId === "github.com" && String(p.uid) === STORE_OWNER_GITHUB_ID
  );
}

export async function isAdminUser(user) {
  if (!user) return false;
  if (isStoreOwnerUser(user)) return true;
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    return snap.exists() && snap.data().role === "admin";
  } catch {
    return false;
  }
}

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
  try {
    localStorage.removeItem("gitstore_auth_hint");
  } catch {}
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

function ensureMobileNav() {
  const nav = document.querySelector(".site-nav");
  if (!nav || document.getElementById("nav-toggle")) return;

  const actions = nav.querySelector(".nav-actions");
  if (actions) {
    const toggle = document.createElement("button");
    toggle.id = "nav-toggle";
    toggle.className = "nav-toggle";
    toggle.type = "button";
    toggle.setAttribute("aria-label", "Toggle navigation menu");
    toggle.setAttribute("aria-expanded", "false");
    toggle.innerHTML = "&#9776;";
    actions.appendChild(toggle);

    const drawer = document.createElement("nav");
    drawer.id = "mobile-drawer";
    drawer.className = "mobile-drawer";
    drawer.setAttribute("aria-label", "Mobile navigation");
    drawer.innerHTML = `
      <a class="btn btn-sm" href="./explore.html">Explore Catalog</a>
      <a class="btn btn-sm" href="./submit.html">Submit Release</a>
      <a class="btn btn-sm" href="./dashboard.html">Queue Status</a>
      <a class="btn btn-sm" href="./profile.html" data-auth-user style="display:none;">Developer Profile</a>
      <a class="btn btn-sm" href="./login.html" data-auth-guest>Developer Sign In</a>
    `;
    nav.insertAdjacentElement("afterend", drawer);

    toggle.addEventListener("click", () => {
      const open = drawer.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }
}

function applyNavAuthState(isSignedIn) {
  document.querySelectorAll("[data-auth-guest]").forEach((el) => {
    el.style.display = isSignedIn ? "none" : "";
  });
  document.querySelectorAll("[data-auth-user]").forEach((el) => {
    el.style.display = isSignedIn ? "inline-flex" : "none";
  });
}

export function syncNavAuth() {
  ensureMobileNav();
  try {
    if (localStorage.getItem("gitstore_auth_hint") === "1") {
      applyNavAuthState(true);
    }
  } catch {}

  watchAuth((user) => {
    try {
      if (user) {
        localStorage.setItem("gitstore_auth_hint", "1");
      } else {
        localStorage.removeItem("gitstore_auth_hint");
      }
    } catch {}
    applyNavAuthState(Boolean(user));
  });
}
