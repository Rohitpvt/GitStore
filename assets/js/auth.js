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

const adminCheckCache = new Map();

export async function isAdminUser(user) {
  if (!user) return false;
  if (isStoreOwnerUser(user)) return true;
  if (!db) return false;
  if (adminCheckCache.has(user.uid)) return adminCheckCache.get(user.uid);
  const promise = getDoc(doc(db, "users", user.uid))
    .then((snap) => snap.exists() && snap.data().role === "admin")
    .catch(() => false);
  adminCheckCache.set(user.uid, promise);
  return promise;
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

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("is-open")) {
        drawer.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }
}

const CONSENT_STORAGE_KEY = "gitstore_consent_v1";

export function getConsentPreferences() {
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      essential: true,
      functional: Boolean(parsed?.functional),
      updatedAt: parsed?.updatedAt || null
    };
  } catch {
    return null;
  }
}

export function hasFunctionalConsent() {
  const prefs = getConsentPreferences();
  return Boolean(prefs && prefs.functional);
}

export function setConsentPreferences({ functional = false } = {}) {
  const payload = {
    essential: true,
    functional: Boolean(functional),
    updatedAt: new Date().toISOString()
  };
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(payload));
    if (!payload.functional) {
      localStorage.removeItem("gitstore_readme_draft_v1");
    }
  } catch {}
  window.dispatchEvent(new CustomEvent("gitstore:consent-updated", { detail: payload }));
  return payload;
}

export function openCookiePreferences() {
  if (typeof document === "undefined") return;
  document.getElementById("gitstore-consent-modal")?.remove();
  const current = getConsentPreferences();
  const functionalChecked = current ? current.functional : false;

  const backdrop = document.createElement("div");
  backdrop.id = "gitstore-consent-modal";
  backdrop.className = "consent-modal-backdrop";
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-labelledby", "consent-modal-title");
  backdrop.innerHTML = `
    <div class="consent-modal">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:12px;">
        <div>
          <span class="tech-label text-cyan">PRIVACY_PREFERENCES</span>
          <h2 id="consent-modal-title" class="font-display" style="font-size:1.3rem; margin-top:4px;">Cookie &amp; Storage Settings</h2>
        </div>
        <button id="consent-modal-close" type="button" class="btn btn-sm" aria-label="Close privacy preferences">✕</button>
      </div>
      <p class="text-muted" style="font-size:0.88rem; line-height:1.5;">
        GitStore uses zero analytics or advertising trackers. Choose whether optional functional browser storage may be used. See our <a class="text-cyan" href="./cookies.html">Cookie &amp; Storage Policy</a>.
      </p>
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="padding:12px; border:1px solid var(--glass-border); background:var(--bg-primary);">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong>Essential Storage &amp; Auth</strong>
            <span class="badge badge-green">ALWAYS ACTIVE</span>
          </div>
          <p class="text-muted" style="font-size:0.82rem; margin-top:6px;">Required for GitHub OAuth sign-in state and saving your consent preference.</p>
        </div>
        <label style="padding:12px; border:1px solid var(--glass-border); background:var(--bg-primary); display:flex; justify-content:space-between; align-items:flex-start; gap:12px; cursor:pointer;">
          <div>
            <strong>Functional Storage (Optional)</strong>
            <p class="text-muted" style="font-size:0.82rem; margin-top:4px;">Saves your README Builder drafts locally in <code>localStorage</code>. Disabling this clears saved drafts.</p>
          </div>
          <input id="consent-functional-toggle" type="checkbox" ${functionalChecked ? "checked" : ""} style="margin-top:4px; width:18px; height:18px;" />
        </label>
      </div>
      <div style="display:flex; flex-wrap:wrap; justify-content:flex-end; gap:10px; margin-top:4px;">
        <button id="consent-modal-reject" type="button" class="btn btn-sm">Reject Non-Essential</button>
        <button id="consent-modal-save" type="button" class="btn btn-sm btn-green">Save Preferences</button>
        <button id="consent-modal-accept" type="button" class="btn btn-sm btn-primary">Accept All</button>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const closeModal = () => {
    backdrop.remove();
    document.removeEventListener("keydown", onEsc);
  };
  const onEsc = (e) => {
    if (e.key === "Escape") closeModal();
  };
  document.addEventListener("keydown", onEsc);

  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  document.getElementById("consent-modal-close")?.addEventListener("click", closeModal);
  document.getElementById("consent-modal-reject")?.addEventListener("click", () => {
    setConsentPreferences({ functional: false });
    document.getElementById("gitstore-consent-banner")?.remove();
    closeModal();
  });
  document.getElementById("consent-modal-save")?.addEventListener("click", () => {
    const toggle = document.getElementById("consent-functional-toggle");
    setConsentPreferences({ functional: Boolean(toggle?.checked) });
    document.getElementById("gitstore-consent-banner")?.remove();
    closeModal();
  });
  document.getElementById("consent-modal-accept")?.addEventListener("click", () => {
    setConsentPreferences({ functional: true });
    document.getElementById("gitstore-consent-banner")?.remove();
    closeModal();
  });
  document.getElementById("consent-modal-close")?.focus();
}

function ensureConsentBanner() {
  if (typeof document === "undefined") return;
  if (getConsentPreferences() !== null) return;
  if (document.getElementById("gitstore-consent-banner")) return;

  const banner = document.createElement("aside");
  banner.id = "gitstore-consent-banner";
  banner.className = "consent-banner";
  banner.setAttribute("role", "region");
  banner.setAttribute("aria-label", "Cookie and storage consent");
  banner.innerHTML = `
    <div style="flex:1; min-width:240px;">
      <div class="tech-label text-cyan" style="margin-bottom:4px;">STORAGE_&_PRIVACY_NOTICE</div>
      <p class="text-muted" style="font-size:0.85rem; line-height:1.45;">
        GitStore uses essential storage for authentication and optional functional storage for README Builder drafts. Zero ad or analytics trackers.
        <a href="./cookies.html" style="color:var(--accent-cyan); text-decoration:underline;">Cookie Policy</a> ·
        <a href="./privacy.html" style="color:var(--accent-cyan); text-decoration:underline;">Privacy Policy</a>
      </p>
    </div>
    <div class="consent-actions">
      <button id="consent-reject-btn" type="button" class="btn btn-sm">Reject Non-Essential</button>
      <button id="consent-custom-btn" type="button" class="btn btn-sm">Customize</button>
      <button id="consent-accept-btn" type="button" class="btn btn-sm btn-green">Accept All</button>
    </div>
  `;
  document.body.appendChild(banner);

  document.getElementById("consent-reject-btn")?.addEventListener("click", () => {
    setConsentPreferences({ functional: false });
    banner.remove();
  });
  document.getElementById("consent-custom-btn")?.addEventListener("click", () => {
    openCookiePreferences();
  });
  document.getElementById("consent-accept-btn")?.addEventListener("click", () => {
    setConsentPreferences({ functional: true });
    banner.remove();
  });
}

function ensureSkipLink() {
  if (typeof document === "undefined") return;
  const mainEl = document.querySelector("main");
  if (mainEl) {
    if (!mainEl.id) mainEl.id = "main-content";
    if (!mainEl.hasAttribute("tabindex")) mainEl.setAttribute("tabindex", "-1");
  }
  if (!document.querySelector(".skip-link") && mainEl) {
    const skip = document.createElement("a");
    skip.className = "skip-link";
    skip.href = `#${mainEl.id}`;
    skip.textContent = "Skip to main content";
    document.body.insertAdjacentElement("afterbegin", skip);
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
            <li><a href="./readme-builder.html">README Builder</a></li>
            <li><a href="./dashboard.html">Batch Queue</a></li>
            <li><a href="./my-releases.html">All Releases</a></li>
            <li><a href="./profile.html">Developer Profile</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-col-title">Legal &amp; Privacy</div>
          <ul class="footer-links">
            <li><a href="./privacy.html">Privacy Policy</a></li>
            <li><a href="./terms.html">Terms of Service</a></li>
            <li><a href="./cookies.html">Cookie Policy</a></li>
            <li><a href="./refund.html">Refund Policy</a></li>
            <li><a href="./data-deletion.html">Data Deletion</a></li>
            <li><a href="./contact.html">Business &amp; Contact</a></li>
            <li><button id="footer-cookie-settings" type="button" style="background:none; border:none; padding:0; color:var(--text-muted); font-size:0.85rem; cursor:pointer; text-decoration:underline;">Cookie Settings</button></li>
          </ul>
        </div>
        <div>
          <div class="footer-col-title">Resources</div>
          <ul class="footer-links">
            <li><a href="https://github.com/Rohitpvt/GitStore" target="_blank" rel="noopener noreferrer">GitHub Repo &nearr;</a></li>
            <li><a href="https://github.com/Rohitpvt/GitStore/tree/main/docs" target="_blank" rel="noopener noreferrer">Documentation &nearr;</a></li>
            <li><a href="./data/feed.xml" target="_blank" rel="noopener noreferrer">RSS Feed &nearr;</a></li>
            <li><a href="./data/feed.json" target="_blank" rel="noopener noreferrer">JSON Feed API &nearr;</a></li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>&copy; 2026 GITSTORE // BUILT BY <a href="https://github.com/Rohitpvt" target="_blank" rel="noopener noreferrer" style="color:var(--accent-cyan); text-decoration:none;">ROHIT GHOSH (@ROHITPVT) &nearr;</a> &middot; <a href="./developer.html?u=Rohitpvt" style="color:var(--accent-green); text-decoration:none;">DEVELOPER SHELF</a></span>
        <span>POWERED BY GITHUB PAGES + ACTIONS + FIREBASE</span>
      </div>
    </div>
  `;
  footer.querySelector("#footer-cookie-settings")?.addEventListener("click", () => {
    openCookiePreferences();
  });
}

export function syncNavAuth() {
  ensureSkipLink();
  ensureMobileNav();
  ensureSharedFooter();
  ensureConsentBanner();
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
