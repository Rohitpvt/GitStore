# GitStore: A Zero-Cost, Two-Platform Static Storefront and Batch-Queued Distribution Architecture for GitHub Releases, AI Agent Skills, and Web Applications

**Author:** Rohit Ghosh  
**Affiliation:** Department of Computer Science / Information Technology, Vivekananda Institute of Professional Studies (VIPS), New Delhi, India  
**Repository:** https://github.com/Rohitpvt/GitStore  
**Live Deployment:** https://rohitpvt.github.io/GitStore/

---

## Abstract

Open-source software, AI agent skills, Model Context Protocol (MCP) plugins, and indie web applications are predominantly hosted on GitHub; however, GitHub's repository interface is engineered for source-code collaboration rather than end-user software discovery. Existing third-party app directories require dedicated backend servers, managed databases, or binary re-hosting, incurring recurring operational expenses and security liabilities. This paper presents **GitStore**, a zero-cost (`$0.00/month`), non-custodial software storefront built strictly on a two-platform serverless architecture combining **GitHub** (GitHub Pages, GitHub Actions, GitHub REST API, and GitHub Releases) and **Firebase Spark** (GitHub OAuth and Cloud Firestore). To overcome GitHub Pages' build-frequency limits and eliminate public database read costs, GitStore introduces a monotonic **Stack/Queue Batch Engine** that accumulates developer submissions in Firestore and compiles static JSON catalogs, per-product manifests, self-hosted SVG badges, and RSS 2.0 / JSON Feed 1.1 endpoints every 20 minutes via GitHub Actions. Public browsing incurs **zero Firestore reads**. Experimental production deployment across **20 automated batches** successfully indexed **80 verified repositories** (28 AI Agent Skills, 26 Desktop Apps, 17 Web Applications, 5 Plugins, and 4 Android APKs), while resolving real-world failure modes including unauthenticated API rate-limit exhaustion, release checksum mis-selection, and cron runner jitter.

---

## Keywords

GitHub Pages, Serverless Architecture, Batch Queueing, Software Distribution, Zero-Cost Hosting, Cloud Firestore, AI Agent Skills, Static Catalog Compilation.

---

## I. Introduction

GitHub serves as the universal distribution hub for open-source executables (`.exe`, `.msi`, `.apk`, `.dmg`, `.AppImage`), developer plugins (`.mcpb`, `.vsix`), AI agent skills (`SKILL.md`), and static web applications [1]. Despite its ubiquity, GitHub's native user interface optimizes for code review, commit trees, and issue tracking rather than end-user software discovery. Non-technical users frequently struggle to locate compiled installers within nested release tags, verify SHA-256 checksums, or distinguish active builds from raw source archives.

Conventional software marketplaces and package portals solve discovery by introducing persistent application servers, relational databases, and object-storage CDNs. For independent developers and academic/community projects, this introduces three barriers:
1. **Recurring Infrastructure Cost:** Hosting servers and binary mirrors requires paid cloud tiers once traffic scales.
2. **Custodial Binary Risk:** Re-hosting third-party executables shifts malware liability and bandwidth costs onto the storefront operator.
3. **Static Site Generator (SSG) Rebuild Bottlenecks:** Purely static sites hosted on GitHub Pages face strict build-minute and deployment-concurrency limits if rebuilt on every single user submission [2].

To address these challenges, **GitStore** proposes a strict two-platform, non-custodial architecture with three core objectives:
- **$0.00/month Operational Cost:** Confining all computation, storage, and authentication within GitHub's free public tier and Firebase's Spark plan [3].
- **Zero Public Database Reads:** Compiling all catalog data into static JSON artifacts so visitor traffic never touches Cloud Firestore.
- **Automated Verification & Cross-Ecosystem Support:** Supporting desktop/mobile binaries, AI agent skills, MCP/IDE plugins, and live web deployments with automated SHA-256 extraction, VirusTotal verification links, and daily link-health monitoring.

---

## II. Literature Review

Existing software discovery and distribution ecosystems fall into four primary categories, each exhibiting trade-offs that motivate GitStore's design:

| Platform / Model | Hosting Model | Binary Custody | Visitor DB Reads | Multi-Ecosystem (Apps + Skills + Web) | Monthly Cost |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **GitHub Releases** [1] | Centralized Git Host | Upstream Author | N/A | Partial (No storefront discovery) | \$0 |
| **F-Droid / SourceForge** [4] | Dedicated Mirrors + DB | Re-hosted / Mirrored | Per-request / CDN | Android-only or Legacy Desktop | High Infra |
| **Package Managers (Winget / Homebrew / npm)** [5] | CLI Manifest Repos | Upstream / Registry | Registry API | CLI/Libraries only | Registry Infra |
| **Awesome-Lists (Markdown)** [6] | Static Git Repo | None | 0 | Unstructured text; no live stats or SHA-256 | \$0 |
| **GitStore (Proposed)** | **GitHub Pages + Actions + Firestore** | **Non-Custodial (Upstream Links)** | **0 (Static JSON)** | **Full (Desktop, APK, Skills, Plugins, Web)** | **\$0** |

*Table I: Comparison of existing software distribution and discovery models against GitStore.*

1. **Upstream Git Hosting (GitHub Releases):** Provides free global CDN delivery for release assets [1], but lacks cross-repository category filtering, storefront previews, unified install snippets, and user reviews.
2. **Mirrored Repositories (F-Droid, SourceForge):** Provide rich catalog UX and security scanning [4], yet require server infrastructure to mirror binaries and maintain relational backends.
3. **CLI Package Managers (Homebrew, Winget, npm):** Automate installation via manifest PRs [5], but remain inaccessible to non-CLI users and exclude web apps and visual README previews.
4. **Curated Markdown Lists (`awesome-*`):** Achieve zero cost [6], but lack automated asset verification, release version bumping, dead-link detection, and structured search.

**Research Gap:** Prior systems do not combine zero-cost static storefront delivery (`0` DB reads for visitors), non-custodial upstream binary linking, automated multi-ecosystem verification (executables + AI agent skills + MCP plugins + live web apps), and transactional submission batching on free-tier serverless infrastructure.

---

## III. Methodology

GitStore implements a **Static-First, Batch-Compiled** pipeline engineered in framework-free HTML5, CSS3, and ES6+ JavaScript Modules (zero bundlers, zero runtime frameworks) paired with Node.js GitHub Actions workers.

### A. Two-Platform Confinement & Zero-Read Storefront
All public browsing pages (`index.html`, `explore.html`, `product.html`, `developer.html`) fetch exclusively from static repository files under `data/`:
- `data/catalog.json`: Compiled index of all published products, category tags, star counts, 7-day velocity scores, and link-health flags.
- `data/categories.json`: Precomputed category counts.
- `data/products/<id>.json`: Full per-product manifest including fallback telemetry (`stars`, `forks`, `language`, `license`, `openIssues`), `sha256`, `releaseNotes`, and `starsHistory`.
- `data/badges/<id>.svg`, `data/feed.xml`, `data/feed.json`: Self-hosted SVG badges, RSS 2.0 feed, and JSON Feed 1.1 API.

Because Firebase SDK queries are restricted to authenticated developer actions (`submit.html`, `dashboard.html`, `profile.html`, `my-releases.html`, `admin.html`) and interactive reviews/bookmarks, anonymous browsing consumes **0 Firestore reads**.

### B. Transactional Stack/Queue Batching Engine
To prevent GitHub Pages deployment collisions and stay well within CI quotas:
1. **Atomic Enqueue:** Client submissions run a Firestore transaction incrementing `/system_config/queue_counter.lastNumber` and writing `/submissions/{id}` with `status: "queued"`.
2. **Scheduled Batch Sweep (`batch-deploy.yml`):** Every 20 minutes (`cron: '7,27,47 * * * *'` UTC), `scripts/process-batch.mjs` authenticates via `FIREBASE_SERVICE_ACCOUNT` and `GITHUB_TOKEN`, queries up to 50 pending items ordered by `queueNumber ASC`, and compiles all valid updates into a **single Git commit** followed by `actions/deploy-pages`.
3. **Ownership & Admin Auto-Publish Gate:** Submissions where `submitterGithubId === repo.owner.id`, or submitted by the store owner (`78869336`) or any verified admin (`users/{uid}.role === "admin"`), auto-publish directly. Unaffiliated third-party submissions route to `needs_review` for manual approval in `admin.html`.
4. **Pre-Deployment Cancellation & Real-Time Reload:** Firestore security rules (`firestore.rules`) permit owners to cancel (`delete`) their own pre-deployment items (`queued`, `needs_review`, `approved_for_batch`, `removal_queued`, `rejected`). On `dashboard.html`, a hybrid watcher combining GitHub Actions workflow polling (`assets/js/dashboard.js`) and Firestore `onSnapshot` automatically reloads the queue page when queued items finish publishing.

### C. Smart Asset Selection, Auto-Healing & Rate-Limit Mitigation
During empirical testing of Bulk URL Queue submissions, two failure modes were identified and resolved:
1. **Checksum-First Release Ordering:** GitHub's Releases API often lists `checksums.txt`, `SHA2-256SUMS`, `.sig`, or extensionless files at index `0`. Both the client (`assets/js/submit.js`) and batch worker (`scripts/process-batch.mjs`) now apply `pickBestReleaseAsset()`—filtering out checksum/signature/metadata patterns and scoring installers/archives (`.exe`/`.msi` > `.apk` > `.dmg`/`.pkg` > `.appimage`/`.deb` > `.mcpb`/`.vsix` > `.zip`/`.tar.gz`)—falling back to `source-archive.zip` when no binary release exists.
2. **Unauthenticated API Rate-Limit Fallback (`403`/`429`):** Browser-side bulk queueing is subject to GitHub's 60 requests/hour unauthenticated IP limit. When rate-limited, `fetchRepoAndReleases()` falls back to `raw.githubusercontent.com` (`README.md`, `readme.md`, `SKILL.md`, `plugin.json`, `.claude-plugin/plugin.json`, `package.json`), rejecting non-existent or private repositories (`404`) before they enter Firestore.

### D. Daily Velocity Tracking, Link Health & Client-Side Security
A secondary daily workflow (`.github/workflows/auto-sync-releases.yml` at `15 2 * * *` UTC) executes `scripts/sync-releases.mjs` to:
- **Compute Weekly Rising (`trendingScore`):** Maintains a rolling 7-day `starsHistory` array per product to compute `starDelta7d`, combined with release asset `download_count` and push-recency boosts:
  $$\text{TrendingScore} = 3 \cdot \Delta\text{Stars}_{7d} + 5 \cdot \log_{10}(\text{Downloads} + 1) + 4 \cdot \log_{10}(\text{Stars} + 1) + \text{RecencyBoost}$$
- **Automated `HEAD` Link Health Checks:** Probes live web deployment URLs (with `GET` fallback on `405`/`501` and an 8-second timeout) and flags dead/404 sites in `admin.html`.
- **CSP-Safe GitHub README Renderer & Verification:** `assets/js/readme.js` renders GitHub-Flavored Markdown and safe HTML inside a strict `default-src 'self'` Content Security Policy using `DOMParser` sanitization, resolving relative image URLs to `raw.githubusercontent.com`, while `product.html` exposes tabbed **`ONE_CLICK_INSTALL`** snippets and one-click **VirusTotal** SHA-256 verification (`https://www.virustotal.com/gui/file/<sha256>`).

---

## IV. Results and Deployment

GitStore is deployed in production at **https://rohitpvt.github.io/GitStore/** [7]. Across **20 completed batch cycles**, the platform indexed **80 active repositories** spanning five software ecosystems, as summarized in Table II.

| Category ID | Display Label | Indexed Count | Share (%) | Primary Delivery Mechanism |
| :--- | :--- | :---: | :---: | :--- |
| `agent-skill` | Agent Skills | 28 | 35.0% | Default-branch zip / `SKILL.md` / Release zip |
| `desktop-app` | Desktop Apps | 26 | 32.5% | Direct GitHub Release binaries (`.exe`, `.dmg`, `.tar.gz`, `.zip`) |
| `web-template` | Web Apps & Templates | 17 | 21.25% | Direct Live Webpage URL / GitHub Pages / Vercel |
| `plugin` | Plugins & MCP | 5 | 6.25% | `.vsix` / `.mcpb` / `plugin.json` / `npx` |
| `android-apk` | Android APK | 4 | 5.0% | Direct GitHub Release `.apk` |
| **Total** | **All Drops** | **80** | **100.0%** | **0 Firestore Reads for Public Visitors** |

*Table II: Production catalog distribution across 80 indexed repositories (Batch #20).*

### Key Empirical Findings
1. **Batch Consolidation Efficiency:** Grouping submissions into 20-minute windows (`7,27,47 * * * *` UTC) reduced GitHub Pages rebuilds from $O(N)$ per-submission builds to $O(1)$ commit-and-deploy cycles per interval, enabling bulk ingestion of 10–25 repositories in a single deployment.
2. **Elimination of Rate-Limit UI Blankouts:** Pre-filling `product.html` telemetry (`STARS`, `FORKS`, `LANGUAGE`, `LICENSE`, `ISSUES`, `Updated`) from static `data/products/*.json` manifests eliminated `--` placeholder failures whenever client browsers exhausted GitHub's 60 req/hr unauthenticated quota.
3. **Cron Jitter Handling:** Because GitHub Actions scheduled crons exhibit 1–5 minute runner queue delays, replacing fixed-window client timers with real-time GitHub Actions run status polling (`isRunning` + `AWAITING RUNNER` hold) and Firestore `onSnapshot` auto-reload eliminated premature timer resets on `dashboard.html`.
4. **Asset Auto-Healing Effectiveness:** Moving `pickBestReleaseAsset()` into the authenticated `process-batch.mjs` pipeline resolved rejections caused by `checksums.txt`, `SHA2-256SUMS`, and extensionless metadata files (`yt-dlp`, `lazygit`, `codex`, `rtk`).

---

## V. Conclusion

GitStore demonstrates that a full-featured, multi-ecosystem software storefront—supporting native binaries, AI agent skills, MCP/IDE plugins, and live web deployments—can operate sustainably at **$0.00/month** without custom backend servers or custodial binary hosting. By pairing static JSON/SVG/RSS compilation in GitHub Actions with transactional Firestore queueing, ownership verification, and automated link-health monitoring, GitStore achieves zero-read scalability for public visitors while providing developers with real-time queue visibility, one-click install snippets, and cryptographic release verification. Future work includes automated GitHub Release webhook triggers for sub-minute owner updates, Service Worker offline catalog caching, and community-curated software collections.

---

## References

[1] GitHub, Inc., "About Releases and Assets — GitHub Docs," *GitHub Documentation*, 2026. [Online]. Available: https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases  
[2] GitHub, Inc., "About GitHub Pages — Usage Limits and Publishing," *GitHub Documentation*, 2026. [Online]. Available: https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages  
[3] Google Firebase, "Firebase Pricing — Spark Plan Quotas (Authentication & Cloud Firestore)," *Firebase Documentation*, 2026. [Online]. Available: https://firebase.google.com/pricing  
[4] F-Droid Limited, "F-Droid Free and Open Source Android App Repository Architecture," *F-Droid Documentation*, 2026. [Online]. Available: https://f-droid.org/docs/  
[5] Microsoft Corporation, "Windows Package Manager (winget) Manifest Repository Architecture," *Microsoft Learn*, 2026. [Online]. Available: https://learn.microsoft.com/en-us/windows/package-manager/  
[6] S. Sorhus, "Awesome: Curated Lists of Software and Resources on GitHub," *GitHub*, 2026. [Online]. Available: https://github.com/sindresorhus/awesome  
[7] R. Ghosh, "GitStore: Open Software & Release Storefront Source and Live Deployment," *GitHub*, 2026. [Online]. Available: https://github.com/Rohitpvt/GitStore  
[8] Zonduo, "Format for IEEE Research Paper — Standard Structure, Typography, and Citation Guidelines," *Zonduo Academic Guides*, 2026. [Online]. Available: https://zonduo.com/format-for-ieee-research-paper.php
