<div align="center">
  <img src="./assets/images/logo-green.svg" alt="GitStore Logo" width="72" height="72" />
  <h1>GITSTORE</h1>
  <p><strong>A Play Store–grade storefront for GitHub Releases, AI Agent Skills, and Plugins — hosted 100% on GitHub Pages with a $0/month Firebase + GitHub Actions batch architecture.</strong></p>

  <p>
    <a href="https://rohitpvt.github.io/GitStore/"><img src="https://img.shields.io/badge/LIVE_STOREFRONT-rohitpvt.github.io%2FGitStore-00ff66?style=for-the-badge&labelColor=040405" alt="Live Storefront" /></a>
    <img src="https://img.shields.io/badge/HOSTING-GitHub_Pages-05d9e8?style=for-the-badge&labelColor=040405" alt="GitHub Pages" />
    <img src="https://img.shields.io/badge/PUBLIC_BROWSING-0_Firestore_Reads-00ff66?style=for-the-badge&labelColor=040405" alt="0 Firestore Reads" />
    <img src="https://img.shields.io/badge/BATCH_SYNC-Every_20_Min-ff2a6d?style=for-the-badge&labelColor=040405" alt="20 Min Batch Sync" />
  </p>
</div>

---

## Storefront Preview

<p align="center">
  <img src="./assets/promo/home-storefront.png" alt="GitStore Home Storefront" width="100%" />
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/promo/explore-catalog.png" alt="Explore Releases & Filters" width="100%" />
      <br /><sub><strong>Explore Catalog</strong> — Instant search, category tabs, tag filters &amp; platform sorting</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/promo/product-detail.png" alt="Product Detail & SHA-256" width="100%" />
      <br /><sub><strong>Product Detail</strong> — Live GitHub stats, SHA-256 verification, &amp; direct download</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./assets/promo/submit-bulk-queue.png" alt="Submit & Bulk URL Queue" width="75%" />
      <br /><sub><strong>Submit &amp; Bulk URL Queue</strong> — Auto-fill metadata from GitHub repos &amp; queue multiple URLs at once</sub>
    </td>
  </tr>
</table>

---

## Why GitStore?

GitHub is full of great desktop apps, Android APKs, CLI tools, web templates, AI agent skills, and plugins — but raw repository pages aren't built for software discovery. **GitStore** turns public GitHub repositories into a clean, searchable storefront **without paying for binary hosting or backend servers**.

- **Zero Middleman Hosting:** Installers (`.exe`, `.apk`, `.dmg`, `.AppImage`, `.zip`) download directly from **GitHub Releases**, while skills (`SKILL.md`), plugins (`plugin.json`), and source-only repos can publish straight from the default branch (`source-archive.zip`).
- **0 Firestore Reads for Visitors:** Public pages (`index.html`, `explore.html`, `product.html`, `developer.html`) read purely from static compiled JSON files (`data/catalog.json`, `data/categories.json`, `data/products/*.json`).
- **Obsidian Neo-Brutalist UI:** Built in framework-free **HTML5, CSS3, and ES6+ JavaScript Modules** (`#040405` dark surfaces, `#00ff66` / `#ff2a6d` / `#05d9e8` neon accents, `30px` blueprint grid, and chamfered tech-cut cards).

---

## Key Features

- **20-Minute Automated Batch Pipeline:** New submissions enter a Firestore queue (`submissions`). Every 20 minutes, [`.github/workflows/batch-deploy.yml`](./.github/workflows/batch-deploy.yml) runs [`scripts/process-batch.mjs`](./scripts/process-batch.mjs) to verify repos via the GitHub API, generate static JSON catalog files, commit once, and redeploy GitHub Pages.
- **Bulk URL Queue & Duplicate Guard:** Paste multiple GitHub repository URLs on [`submit.html`](./submit.html) to auto-detect release assets, categories, platforms, descriptions, and promo images — with automatic `raw.githubusercontent.com` rate-limit fallback and duplicate repo detection.
- **Owner Auto-Publish & Moderation:** Submissions where the signed-in GitHub user owns the repository auto-publish in the next batch. Community submissions route to [`admin.html`](./admin.html) (`needs_review`) for admin approval.
- **Developer Queue & Re-Queueing:** Track live batch countdowns on [`dashboard.html`](./dashboard.html), edit queued/rejected listings, or re-queue all rejected items in one click.
- **Security & Trust Signals:** SHA-256 digest display with one-click copy, verified owner badges, live GitHub stars/forks/license/contributors, user reviews, library bookmarks, and broken-link/abuse reporting.

---

## Architecture Overview

```text
Developer (GitHub OAuth)
   │
   ▼  submit.html / Bulk URL Queue
Cloud Firestore (submissions queue + moderation + reviews + bookmarks)
   │
   ▼  Every 20 minutes (GitHub Actions: batch-deploy.yml)
scripts/process-batch.mjs
   ├─ Verifies repo, releases, SKILL.md / plugin.json / source-archive.zip
   ├─ Computes metadata & writes data/catalog.json + data/products/*.json
   └─ Commits & triggers GitHub Pages deploy
   │
   ▼  0 DB Reads
Static Storefront (https://rohitpvt.github.io/GitStore/)
```

---

## Project Structure

```text
GitStore/
├── .github/workflows/
│   ├── batch-deploy.yml        # 20-minute batch processor & GitHub Pages deploy
│   └── auto-sync-releases.yml  # Periodic release sync workflow
├── assets/
│   ├── branding/               # Brand SVGs & assets
│   ├── css/                    # tokens.css, base.css, components.css, pages.css
│   ├── images/                 # App icons, favicons & SVG logos
│   ├── js/                     # auth.js, catalog.js, dashboard.js, submit.js, reviews.js, profile.js, motion.js
│   └── promo/                  # Storefront promo screenshots
├── data/
│   ├── catalog.json            # Compiled static catalog index
│   ├── categories.json         # Category counts & filters
│   └── products/               # Per-product static JSON payloads
├── docs/                       # PRD, TRD, SDD, database schema & setup guides
├── scripts/
│   └── process-batch.mjs       # Batch verification & static catalog compiler
├── index.html                  # Storefront landing page
├── explore.html                # Searchable & filterable catalog
├── product.html                # Product detail, SHA-256 & download view
├── submit.html                 # Single & Bulk URL Queue submission page
├── dashboard.html              # Developer queue tracker & Re-Queue Rejected
├── developer.html              # Developer profile & shelf
├── profile.html                # User library, bookmarks & submitted apps
├── admin.html                  # Admin moderation & reports panel
├── login.html                  # GitHub OAuth sign-in
└── firestore.rules             # Cloud Firestore security rules
```

---

## Documentation

Full architectural specs and setup guides are available in [`docs/`](./docs/README.md):

- [`docs/PRD.md`](./docs/PRD.md) — Product Requirements Document
- [`docs/TRD.md`](./docs/TRD.md) — Technical Requirements & API Contracts
- [`docs/SDD.md`](./docs/SDD.md) — System Design & Batch Architecture
- [`docs/DATABASE_SCHEMA.md`](./docs/DATABASE_SCHEMA.md) — Firestore Schema & Security Rules
- [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md) — Firebase & GitHub OAuth Setup
- [`docs/DEPLOYMENT_GUIDE.md`](./docs/DEPLOYMENT_GUIDE.md) — GitHub Pages & 20-Min Batch Workflow

---

<div align="center">
  <sub>Built with zero bundlers and zero backend servers · <a href="https://rohitpvt.github.io/GitStore/">Explore GitStore</a></sub>
</div>
