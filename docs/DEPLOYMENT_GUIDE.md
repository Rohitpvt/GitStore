# Deployment Guide — GitStore

## 1. GitHub Pages Setup
1. Open your repository on GitHub → **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.
3. Ensure **Workflow permissions** under **Settings → Actions → General** are set to **Read and write permissions** (or scoped explicitly in the workflow YAML: `contents: write`, `pages: write`, `id-token: write`).

## 2. 10-Minute Batch Workflow (`.github/workflows/batch-deploy.yml`)
- **Schedule:** `cron: '*/10 * * * *'` (runs every 10 minutes).
- **Manual Trigger:** `workflow_dispatch` (allows immediate deployment when needed).
- **Push Trigger:** Deploys immediately when `index.html`, `assets/`, or `data/` are updated directly on `main`.

### How It Prevents Build Limit Failures
1. **Concurrency Guard:** `concurrency: { group: "pages", cancel-in-progress: false }` ensures deployments never collide.
2. **No-Op Exit:** If Firestore has `0` queued/approved submissions, `process-batch.mjs` exits without modifying files, skipping unnecessary commits.
3. **Single Batch Commit:** Multiple developer submissions accumulated over 10 minutes are compiled into `data/catalog.json` and `data/products/*.json` in **one commit** and **one Pages deploy**.

## 3. Environment & Secrets
- `FIREBASE_SERVICE_ACCOUNT`: Required for `scripts/process-batch.mjs` to read/update Firestore.
- `GITHUB_TOKEN`: Automatically provided by GitHub Actions for verifying public repositories/releases and committing `data/` updates.
