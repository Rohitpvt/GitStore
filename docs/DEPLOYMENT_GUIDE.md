# Deployment Guide — GitStore

## 1. GitHub Pages Setup
1. Open your repository on GitHub → **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Ensure **Workflow permissions** under **Settings → Actions → General** are set to **Read and write permissions** (scoped in YAML via `contents: write`, `pages: write`, `id-token: write`).

## 2. Automated Workflows

### 20-Minute Batch & Pages Deploy (`.github/workflows/batch-deploy.yml`)
- **Schedule:** `cron: '7,27,47 * * * *'` UTC (every 20 minutes).
- **Manual Trigger:** `workflow_dispatch` (allows immediate batch + deploy).
- **Push Trigger:** Deploys immediately when site files (`*.html`, `assets/`, `data/`, etc.) are pushed to `main` (ignoring `docs/**` and `README.md`).
- **Concurrency Guard:** `concurrency: { group: "pages", cancel-in-progress: false }` prevents deployment collisions.
- **No-Op Exit:** If Firestore has `0` queued/approved/removal items and `0` featured overrides, `process-batch.mjs` exits cleanly without committing.
- **Outputs:** Updates `data/catalog.json`, `data/categories.json`, `data/products/*.json`, `data/badges/*.svg`, `data/feed.xml`, and `data/feed.json` in a single commit.

### Daily Release Sync, Velocity & Link Health (`.github/workflows/auto-sync-releases.yml`)
- **Schedule:** `cron: '15 2 * * *'` UTC (daily) + `workflow_dispatch`.
- **Script:** Runs `node scripts/sync-releases.mjs` to bump new GitHub Releases, compute 7-day star-delta velocity (`starDelta7d` / `trendingScore`), `HEAD`-check live web URLs (`linkHealth`), and regenerate SVG badges and RSS/JSON feeds.

## 3. Environment & Secrets
- `FIREBASE_SERVICE_ACCOUNT`: Required for `scripts/process-batch.mjs` to read/update Firestore.
- `GITHUB_TOKEN`: Automatically provided by GitHub Actions for verifying public repositories/releases and committing `data/` updates.
