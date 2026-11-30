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

function ensureSharedFooter() {
  if (typeof document === "undefined") return;
  let footer = document.querySelector("footer.site-footer");
  if (!footer) {
    footer = document.createElement("footer");
    footer.className = "site-footer";
    document.body.appendChild(footer);
  }
  if (footer.dataset.enhanced === "1") return;
  footer.dataset.enhanced = "1";
  footer.innerHTML = `
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <a class="brand-logo" href="./index.html" style="width:fit-content;">
            <img src="./assets/images/logo-green.svg" alt="GitStore Logo" width="24" height="24" style="display:inline-block;" />
            <span>GITSTORE</span>
          </a>
          <p class="footer-brand-desc">
            Play Store-grade storefront for GitHub Releases, AI Agent Skills, Plugins &amp; Web Apps. Zero middleman hosting.
          </p>
          <div class="footer-status">
            <span class="footer-status-dot" aria-hidden="true"></span>
            <span>BATCH_SYNC // EVERY 20 MIN</span>
          </div>
        </div>
        <div>
          <div class="footer-col-title">Storefront</div>
          <ul class="footer-links">
            <li><a href="./index.html">Home Depot</a></li>
            <li><a href="./explore.html">Explore Catalog</a></li>
            <li><a href="./explore.html#featured">Featured Drops</a></li>
            <li><a href="./login.html">Developer Sign In</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-col-title">Developers</div>
          <ul class="footer-links">
            <li><a href="./submit.html">Drop a Release</a></li>
            <li><a href="./dashboard.html">Batch Queue</a></li>
            <li><a href="./my-releases.html">All Releases</a></li>
            <li><a href="./profile.html">Developer Profile</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-col-title">Resources</div>
          <ul class="footer-links">
            <li><a href="https://github.com/Rohitpvt/GitStore" target="_blank" rel="noopener noreferrer">GitHub Repo &nearr;</a></li>
            <li><a href="https://github.com/Rohitpvt/GitStore/tree/main/docs" target="_blank" rel="noopener noreferrer">Documentation &nearr;</a></li>
            <li><a href="https://github.com/Rohitpvt/GitStore/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener noreferrer">Contributing &nearr;</a></li>
            <li><a href="https://github.com/Rohitpvt/GitStore/issues" target="_blank" rel="noopener noreferrer">Report Issue &nearr;</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 GITSTORE // BUILT BY <a href="https://github.com/Rohitpvt" target="_blank" rel="noopener noreferrer" style="color:var(--accent-cyan); text-decoration:none;">ROHIT GHOSH (@ROHITPVT) &nearr;</a> &middot; <a href="./developer.html?u=Rohitpvt" style="color:var(--accent-green); text-decoration:none;">DEVELOPER SHELF</a></span>
        <span>POWERED BY GITHUB PAGES + ACTIONS + FIREBASE</span>
      </div>
    </div>
  `;
}

export function syncNavAuth() {
  ensureMobileNav();
  ensureSharedFooter();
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
