<div align="center">
  <img src="./assets/images/logo-green.svg" alt="GitStore Logo" width="72" height="72" />
  <h1>GITSTORE</h1>
  <p><strong>A Play Store–grade storefront for GitHub Releases, AI Agent Skills, Plugins &amp; Live Web Apps — hosted 100% on GitHub Pages with a $0/month Firebase + GitHub Actions batch architecture.</strong></p>

  <p>
    <a href="https://rohitpvt.github.io/GitStore/"><img src="https://img.shields.io/badge/LIVE_STOREFRONT-rohitpvt.github.io%2FGitStore-00ff66?style=for-the-badge&labelColor=040405" alt="Live Storefront" /></a>
    <img src="https://img.shields.io/badge/HOSTING-GitHub_Pages-05d9e8?style=for-the-badge&labelColor=040405" alt="GitHub Pages" />
    <img src="https://img.shields.io/badge/PUBLIC_BROWSING-0_Firestore_Reads-00ff66?style=for-the-badge&labelColor=040405" alt="0 Firestore Reads" />
    <img src="https://img.shields.io/badge/BATCH_SYNC-Every_20_Min-ff2a6d?style=for-the-badge&labelColor=040405" alt="20 Min Batch Sync" />
  </p>
</div>

---

## Launch Video

<p align="center">
  <a href="https://github.com/Rohitpvt/GitStore/raw/main/assets/promo/launch-video.mp4">
    <img src="./assets/promo/launch-video-poster.jpg" alt="Watch GitStore Launch Video" width="100%" />
  </a>
  <br />
  <sub><strong>20-Second Launch Trailer</strong> — <a href="./assets/promo/launch-video.mp4">Watch / Download MP4 (1080p)</a></sub>
</p>

---

## Storefront Preview

<p align="center">
  <img src="./assets/promo/home-storefront.png" alt="GitStore Home Storefront" width="100%" />
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/promo/explore-catalog.png" alt="Explore Releases & Filters" width="100%" />
      <br /><sub><strong>Explore Catalog</strong> — Instant search, category tabs, tag filters &amp; Weekly Rising sorting</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/promo/product-detail.png" alt="Product Detail & Live README" width="100%" />
      <br /><sub><strong>Product Detail</strong> — Live GitHub README, SHA-256 + VirusTotal scan, Quick-Install &amp; SVG badge</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./assets/promo/submit-bulk-queue.png" alt="Submit & Bulk URL Queue" width="75%" />
      <br /><sub><strong>Submit &amp; Bulk URL Queue</strong> — Smart asset picker, duplicate guard &amp; multi-repo queueing</sub>
    </td>
  </tr>
</table>

---

## Why GitStore?

GitHub hosts great desktop apps, Android APKs, CLI tools, web apps, AI agent skills, and MCP/IDE plugins — but raw repository pages aren't built for software discovery. **GitStore** turns public GitHub repositories into a clean, searchable storefront **without paying for binary hosting or backend servers**.

- **Zero Middleman Hosting:** Installers and packages (`.exe`, `.msi`, `.apk`, `.dmg`, `.pkg`, `.AppImage`, `.deb`, `.mcpb`, `.zip`, `.tar.gz`, `.tgz`, etc.) download directly from **GitHub Releases**, while skills (`SKILL.md`), plugins (`plugin.json`), and source-only repos publish from their default branch (`source-archive.zip`), and web apps link straight to their **Live Webpage**.
- **0 Firestore Reads for Visitors:** Public pages (`index.html`, `explore.html`, `product.html`, `developer.html`) read purely from static compiled JSON files (`data/catalog.json`, `data/categories.json`, `data/products/*.json`).
- **Obsidian Neo-Brutalist UI:** Built in framework-free **HTML5, CSS3, and ES6+ JavaScript Modules** (`#040405` dark surfaces, `#00ff66` / `#ff2a6d` / `#05d9e8` neon accents, `30px` blueprint grid, chromatic hero typography, and chamfered tech-cut cards).

---

## Key Features

- **20-Minute Automated Batch Pipeline:** Submissions enter a Firestore queue (`submissions`). Every 20 minutes (`7,27,47 * * * *` UTC), [`.github/workflows/batch-deploy.yml`](./.github/workflows/batch-deploy.yml) runs [`scripts/process-batch.mjs`](./scripts/process-batch.mjs) to verify repos, auto-heal checksum/unsupported asset selections, compile static JSON, SVG badges, and RSS/JSON feeds, commit once, and redeploy GitHub Pages.
- **Weekly Rising & Daily Telemetry Sync:** [`.github/workflows/auto-sync-releases.yml`](./.github/workflows/auto-sync-releases.yml) runs [`scripts/sync-releases.mjs`](./scripts/sync-releases.mjs) daily to bump new releases, track 7-day star-delta velocity & release download counts for **Weekly Rising**, and `HEAD`-check live web deployment URLs.
- **Live GitHub README Viewer & Quick-Install Tabs:** [`product.html`](./product.html) renders full GitHub-Flavored Markdown + HTML (`assets/js/readme.js`) with resolved repo images, alongside tabbed **`ONE_CLICK_INSTALL`** snippets (`PowerShell`, `cURL`, `GH CLI`, `MCP JSON`, `NPX`, `Skill Clone`, `Git Clone`).
- **Self-Hosted SVG Badges & Feeds:** Generates Shields-style SVG badges (`data/badges/<id>.svg`) and **RSS 2.0** ([`data/feed.xml`](./data/feed.xml)) + **JSON Feed 1.1** ([`data/feed.json`](./data/feed.json)) endpoints on every batch/sync run.
- **Bulk URL Queue & Duplicate Guard:** Paste multiple GitHub URLs on [`submit.html`](./submit.html) with smart binary asset prioritization, `raw.githubusercontent.com` rate-limit fallback, and duplicate checking against both the live catalog and Firestore submissions.
- **Owner & Admin Auto-Publish + Moderation:** Submissions from the **repository owner**, **store owner**, or **any admin** auto-publish directly in the next batch; third-party submissions route to [`admin.html`](./admin.html) (`needs_review`), which also hosts **Live Web Link Health**, **Published Repo Reports**, and **Featured Homepage Toggles**.
- **Real-Time Queue & Developer Hub:** Track live GitHub Actions runner status and auto-reload on publish in [`dashboard.html`](./dashboard.html), cancel queued items before deployment, re-queue rejected drops with auto-re-detection, and manage all releases in [`profile.html`](./profile.html) and [`my-releases.html`](./my-releases.html).
- **Security & Trust Signals:** SHA-256 digest display with one-click **Copy** and **VirusTotal Scan** (`VT Scan ↗`), verified owner badges, static-fallback repo telemetry, user reviews/replies, library bookmarks, and broken-link reporting.

---

## Architecture Overview

```text
Developer (GitHub OAuth)
   │
   ▼  submit.html / Bulk URL Queue / dashboard.html
Cloud Firestore (submissions queue, users, bookmarks, reviews, reports, featured_overrides)
   │
   ├─► Every 20 min (batch-deploy.yml → scripts/process-batch.mjs)
   │     ├─ Verifies repo, auto-selects valid assets, publishes owner/admin drops
   │     └─ Writes data/catalog.json, data/products/*.json, data/badges/*.svg, feed.xml, feed.json
   │
   └─► Daily (auto-sync-releases.yml → scripts/sync-releases.mjs)
         ├─ Bumps latest releases, computes 7-day star-delta velocity (Weekly Rising)
         └─ HEAD-checks live web URLs & flags dead links for admin.html
   │
   ▼  0 DB Reads
Static Storefront (https://rohitpvt.github.io/GitStore/)
```

---

## Project Structure

```text
GitStore/
├── .github/workflows/
│   ├── batch-deploy.yml        # 20-min batch processor & GitHub Pages deploy
│   └── auto-sync-releases.yml  # Daily release sync, velocity & link health check
├── assets/
│   ├── branding/               # Brand SVGs & assets
│   ├── css/                    # tokens.css, base.css, components.css, pages.css
│   ├── images/                 # App icons, favicons & SVG logos
│   ├── js/                     # auth.js, catalog.js, dashboard.js, submit.js, readme.js, reviews.js, profile.js, motion.js
│   └── promo/                  # Storefront promo screenshots
├── data/
│   ├── catalog.json            # Compiled static catalog index
│   ├── categories.json         # Category counts & filters
│   ├── feed.xml                # Auto-generated RSS 2.0 feed
│   ├── feed.json               # Auto-generated JSON Feed 1.1 endpoint
│   ├── badges/                 # Self-hosted per-product SVG badges
│   └── products/               # Per-product static JSON payloads
├── docs/                       # PRD, TRD, SDD, database schema & setup guides
├── scripts/
│   ├── process-batch.mjs       # Batch verification & static catalog compiler
│   ├── sync-releases.mjs       # Daily release sync, trending & link health worker
│   └── lib/                    # github.mjs, badge.mjs, feed.mjs
├── index.html                  # Storefront landing page (Featured, Weekly Rising, Latest)
├── explore.html                # Searchable & filterable catalog
├── product.html                # Product detail, live README, Quick-Install, VT Scan & reviews
├── submit.html                 # Single & Bulk URL Queue submission page
├── dashboard.html              # Real-time Developer Queue, Cancel & Re-Queue Rejected
├── my-releases.html            # Dedicated archive of all developer releases
├── developer.html              # Public developer profile & shelf
├── profile.html                # Developer settings, recent releases & saved library
├── admin.html                  # Admin review queue, link health monitor, reports & featured toggle
├── login.html                  # GitHub OAuth sign-in
└── firestore.rules             # Cloud Firestore security rules
```

---

## Documentation

Full architectural specs and setup guides are available in [`docs/`](./docs/README.md):

- [`docs/PRD.md`](./docs/PRD.md) — Product Requirements Document
- [`docs/TRD.md`](./docs/TRD.md) — Technical Requirements & API Contracts
- [`docs/SDD.md`](./docs/SDD.md) — System Design & Batch Architecture
- [`docs/APP_FLOW.md`](./docs/APP_FLOW.md) — User, Developer, Batch & Admin Flows
- [`docs/DATABASE_SCHEMA.md`](./docs/DATABASE_SCHEMA.md) — Firestore Schema & Security Rules
- [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md) — Firebase & GitHub OAuth Setup
- [`docs/DEPLOYMENT_GUIDE.md`](./docs/DEPLOYMENT_GUIDE.md) — GitHub Pages & Batch Workflows

---

<div align="center">
  <sub>Built with zero bundlers and zero backend servers by <a href="https://github.com/Rohitpvt">Rohit Ghosh (@Rohitpvt)</a> · <a href="https://rohitpvt.github.io/GitStore/">Explore GitStore</a></sub>
</div>
