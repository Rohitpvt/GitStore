# Application Flow (`APP_FLOW.md`) — GitStore

## 1. Visitor / Downloader Flow
1. User opens `index.html` → views **Featured Drops**, **Weekly Rising** (`VELOCITY_RADAR`), and **Latest Drops** loaded from `data/catalog.json`.
2. User clicks **Explore** (`explore.html`) → filters by category (`Desktop Apps`, `Android APK`, `CLI Tools`, `Web Templates`, `Agent Skills`, `Plugins`), platform, topic tags, or sorts by `Newest`, `Weekly Rising` (`?sort=trending`), `Most Starred`, `Top Rated`, or `Recently Updated`.
3. User clicks **Inspect** → navigates to `product.html?id=<productId>` → loads `data/products/<productId>.json` and live GitHub `README.md` (`raw.githubusercontent.com`).
4. User inspects telemetry, SHA-256 + **VT Scan ↗**, tabbed **`ONE_CLICK_INSTALL`** snippets (`PowerShell`, `cURL`, `GH CLI`, `MCP JSON`, `NPX`, `Skill Clone`, `Git Clone`), and clicks **Download Release** or **Live Webpage ↗**.
5. Signed-in users can post ratings/reviews, reply in threads, bookmark to **Saved Library**, or flag broken links/abuse.

## 2. Developer Submission & Queue Flow
1. Developer signs in with **GitHub OAuth** (`login.html`).
2. On `submit.html`, developer either:
   - Uses the **Single Submission** wizard (auto-fills metadata, picks best release binary skipping checksums/signatures, or detects `SKILL.md` / `plugin.json` / live web URL), or
   - Uses **Bulk URL Queue** (pastes multiple repo URLs, checks duplicates against `catalog.json` + Firestore submissions, and queues all valid repos).
3. On `dashboard.html`, developer tracks real-time batch countdown + GitHub Actions status, can **Cancel** any queued item before deployment, or click **Re-Queue Rejected** (which re-detects assets). Once published, `dashboard.html` auto-reloads via Firestore `onSnapshot` / Actions watcher.
4. On `profile.html` & `my-releases.html`, developer manages profile settings, views recent activity, or browses/edits/removes all releases.

## 3. 20-Minute Batch & Daily Sync Worker Flows
1. **Batch Deploy (`batch-deploy.yml` → `scripts/process-batch.mjs`):**
   - Runs at `7,27,47 * * * *` UTC (`workflow_dispatch` supported).
   - Queries `status in ["queued", "approved_for_batch", "removal_queued"]`.
   - Verifies repo/assets (auto-healing checksum/unsupported assets), applies `featured_overrides`, auto-publishes **repo owner**, **store owner (`78869336`)**, and **admin** submissions, and routes other third-party submissions to `needs_review`.
   - Compiles `data/catalog.json`, `data/categories.json`, `data/products/*.json`, `data/badges/*.svg`, `data/feed.xml`, and `data/feed.json`, commits once, and deploys GitHub Pages.
2. **Daily Sync (`auto-sync-releases.yml` → `scripts/sync-releases.mjs`):**
   - Runs daily (`15 2 * * *` UTC) to bump new releases, compute 7-day `starDelta7d` + `trendingScore`, `HEAD`-check live web URLs (`linkHealth`), and refresh badges/feeds.

## 4. Admin Moderation Flow (`admin.html`)
1. Admin reviews `needs_review` community submissions (**Approve** → `approved_for_batch`, or **Reject** with reason).
2. Admin monitors **Live Web Link Health** (dead `404`/unreachable sites flagged automatically) and resolves **Published Repo Reports** + **Featured Homepage Toggles**.
