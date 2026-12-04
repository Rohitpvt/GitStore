# Technical Requirements Document (TRD) — GitStore

## 1. Platform & Stack Constraints
- **Strict Two-Platform Architecture:**
  1. **GitHub:** GitHub Pages (static hosting), GitHub Actions (20-minute batch worker & daily sync worker), GitHub REST API & `raw.githubusercontent.com` (repo/release verification & live READMEs), GitHub Releases (binary delivery).
  2. **Firebase (Spark Free Plan):** Firebase Authentication (GitHub OAuth), Cloud Firestore (user profiles, bookmarks, submission queue, reviews, reports, featured overrides), Firestore Security Rules.
- **Frontend Stack:** Pure **HTML5, CSS3, and ES6+ JavaScript Modules**. Zero frameworks, zero build step, zero npm runtime dependencies in the browser.
- **Operational Cost Target:** `$0.00 / month`.

## 2. Functional & API Contracts
- **Public Catalog & Feed Artifacts (`0` Firestore Reads):**
  - `data/catalog.json` — Published product summaries (`stars`, `starDelta7d`, `releaseDownloads`, `trendingScore`, `linkHealth`, `featured`, `verifiedOwner`).
  - `data/categories.json` — Category definitions and counts.
  - `data/products/<productId>.json` — Full product details, fallback telemetry (`stars`, `forks`, `language`, `license`, `openIssues`), `starsHistory`, `sha256`, `releaseNotes`, and `linkHealth`.
  - `data/badges/<productId>.svg` — Self-hosted Shields-style SVG badge per product.
  - `data/feed.xml` & `data/feed.json` — RSS 2.0 and JSON Feed 1.1 endpoints.
- **Submission Queueing (Firestore):**
  - Authenticated developers write to `/submissions/{submissionId}` with sequential `queueNumber` from `/system_config/queue_counter`.
  - Users can cancel (delete) their own pre-deployment submissions (`queued`, `needs_review`, `approved_for_batch`, `removal_queued`, `rejected`), or edit/re-queue/remove published listings.
- **GitHub API Verification (Batch & Daily Sync Workers):**
  - `GET /repos/{owner}/{repo}` — Verify public repo exists and extract owner ID, stars, forks, language, license, issues, topics, and default branch.
  - `GET /repos/{owner}/{repo}/releases` — Verify release assets, compute `sha256` from GitHub digest/checksum files, and auto-heal unsupported/checksum selections via `pickBestReleaseAsset()` or `source-archive.zip`.
- **Ownership & Auto-Publish Policy:**
  - Submissions from the **repository owner** (`submitterGithubId === repo.owner.id`), **store owner** (`78869336`), or **any admin** (`users/{uid}.role === "admin"`) **auto-publish** in the next 20-minute batch.
  - Other third-party submissions are routed to `needs_review` for admin approval.

## 3. Quota & Performance Targets
- **GitHub Pages:** Batch deploy runs at `cron: '7,27,47 * * * *'` UTC (`batch-deploy.yml`) and daily sync at `cron: '15 2 * * *'` UTC (`auto-sync-releases.yml`).
- **Firebase Spark Plan:** Anonymous browsing uses `0` Firestore reads; authenticated queue/profile/review/bookmark operations stay well within Spark free-tier limits.
- **Frontend Performance:** Strict CSP (`default-src 'self'`), static assets + JSON load in `< 1s`, `prefers-reduced-motion` respected.
