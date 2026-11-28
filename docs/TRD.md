# Technical Requirements Document (TRD) — GitStore

## 1. Platform & Stack Constraints
- **Strict Two-Platform Architecture:**
  1. **GitHub:** GitHub Pages (static hosting), GitHub Actions (10-minute batch worker), GitHub REST API (repo & release asset verification), GitHub Releases (binary delivery).
  2. **Firebase (Spark Free Plan):** Firebase Authentication (GitHub OAuth), Cloud Firestore (user profiles, submission queue, queue counter), Firestore Security Rules.
- **Frontend Stack:** Pure **HTML5, CSS3, and ES6+ JavaScript Modules**. Zero frameworks, zero build step, zero npm runtime dependencies in the browser.
- **Operational Cost Target:** `$0.00 / month`.

## 2. Functional & API Contracts
- **Public Catalog Reads (`0` Firestore Reads):**
  - `data/catalog.json` — Array of published product summaries for `index.html` and `explore.html`.
  - `data/categories.json` — Category definitions and counts.
  - `data/products/<productId>.json` — Full product details, release info, and promo image URLs for `product.html`.
- **Submission Queueing (Firestore):**
  - Client writes to `/submissions/{submissionId}` only when authenticated.
  - Sequential `queueNumber` is assigned atomically via `/system_config/queue_counter`.
  - Client cannot set `status` to anything other than `"queued"`, and cannot write worker-managed fields (`reviewedAt`, `publishedProductId`, `rejectionReason`).
- **GitHub API Verification (Batch Worker):**
  - `GET /repos/{owner}/{repo}` — Verify public repo exists and extract owner ID, stars, license, and default branch.
  - `GET /repos/{owner}/{repo}/releases` — Verify the specified asset filename exists (`.exe`, `.apk`, `.zip`, `.dmg`) and capture `browser_download_url`, `size`, and `tag_name`.
- **Ownership Policy:**
  - If `submitterGithubId === repo.owner.id` (verified from Firebase Auth GitHub provider claims), the submission **auto-publishes** in the 10-minute batch.
  - Otherwise, it is marked `needs_review` for admin approval.

## 3. Quota & Performance Targets
- **GitHub Pages:** Single batch commit + deploy at most once every 10 minutes (`cron: '*/10 * * * *'`), staying well within GitHub Pages' build limits.
- **Firebase Spark Plan:** Anonymous browsing uses 0 Firestore reads; authenticated users only read/write their own submissions.
- **Frontend Performance:** Static assets + JSON load in `< 1s` on broadband; `prefers-reduced-motion` respected.
