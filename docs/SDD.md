# System Design Document (SDD) — GitStore

## 1. High-Level Architecture

```text
+-------------------+      Static JSON / SVG / RSS (0 DB reads)    +--------------------+
|   End User        | <------------------------------------------- |   GitHub Pages     |
|   Browser         |      Direct Binary / Live Web / README       |   (HTML/CSS/JS +   |
+-------------------+ -------------------------------------------> |    data/*)         |
                                                                   +--------------------+
                                                                             ^
                                                                             | Commit & Deploy
                                                                             | (20m Batch + Daily Sync)
+-------------------+      GitHub OAuth + Queue / Reviews          +--------------------+
|   Developer       | -------------------------------------------> |  GitHub Actions    |
|   Browser         |      (submissions, bookmarks, cancel)        |  process-batch &   |
+-------------------+                                              |  sync-releases     |
         |                                                         +--------------------+
         v                                                                   ^
+----------------------------------------------------------------------------+
|   Firebase (Auth + Cloud Firestore)                                        |
|   - /users/{uid} (+ /bookmarks/{productId})                                |
|   - /submissions/{submissionId} (queued, needs_review, published, etc.)    |
|   - /products/{productId}/reviews/{reviewId}                               |
|   - /reports/{reportId} & /featured_overrides/{productId}                  |
|   - /system_config/queue_counter                                           |
+----------------------------------------------------------------------------+
```

## 2. Core Subsystems

### 2.1 Static-First Storefront & Live Enrichment
- Public pages (`index.html`, `explore.html`, `product.html`, `developer.html`) fetch static JSON from `./data/` using `fetch()`.
- `product.html` renders live GitHub `README.md` via `raw.githubusercontent.com` (`assets/js/readme.js`), pre-fills telemetry from `data/products/<id>.json`, and enriches live stats/contributors via `api.github.com` when within rate limits.

### 2.2 Stack / Queue Batching Engine (`scripts/process-batch.mjs`)
1. **Enqueue:** `submit.html` runs a Firestore transaction incrementing `/system_config/queue_counter.lastNumber` and creating `/submissions/{id}` with `status: "queued"`.
2. **Scheduled Sweep:** `.github/workflows/batch-deploy.yml` runs at `7,27,47 * * * *` UTC or via `workflow_dispatch`.
3. **Process, Auto-Heal & Verify:** Queries `status in ["queued", "approved_for_batch", "removal_queued"]` ordered by `queueNumber ASC`, verifies repos/assets via `GITHUB_TOKEN`, auto-heals checksum/unsupported selections, and applies `featured_overrides`.
4. **Auto-Publish Gate:**
   - **Repo Owner / Store Owner (`78869336`) / Admin:** Compiles `data/catalog.json`, `data/categories.json`, `data/products/<id>.json`, `data/badges/<id>.svg`, `data/feed.xml`, and `data/feed.json`, then sets Firestore `status: "published"`.
   - **Other Third-Party:** Routes to `status: "needs_review"`.
   - **Invalid Repo/Asset:** Sets `status: "rejected"` with `rejectionReason`.
5. **Real-Time Queue Tracking:** `dashboard.html` combines GitHub Actions workflow status polling (`assets/js/dashboard.js`) with a Firestore `onSnapshot` watcher to auto-reload when queued items publish.

### 2.3 Daily Sync, Velocity & Link Health (`scripts/sync-releases.mjs`)
- `.github/workflows/auto-sync-releases.yml` runs daily (`15 2 * * *` UTC) to bump new GitHub Releases, maintain 7-day `starsHistory` (`starDelta7d` + `trendingScore` for **Weekly Rising**), `HEAD`-check live web URLs (`linkHealth`), and regenerate SVG badges and RSS/JSON feeds.
