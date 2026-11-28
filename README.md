# GitStore // Open Software & Release Storefront

> **A Play Store–style storefront for GitHub Releases (`.exe`, `.apk`, `.zip`, `.dmg`) — hosted 100% on GitHub Pages with a $0/month Firebase + GitHub Actions batch architecture.**

GitStore lets developers showcase and distribute finished software, installers, and tools directly from their public GitHub repositories without paying for binary hosting or backend servers.

---

## Key Architecture

1. **Zero-Cost Two-Platform Stack:**
   - **GitHub:** GitHub Pages (static storefront), GitHub Actions (10-minute batch processor), GitHub Releases (direct binary downloads).
   - **Firebase (Spark Free Plan):** Firebase Auth (GitHub OAuth) & Cloud Firestore (submission queue stack).
2. **Framework-Free Frontend:**
   - Pure **HTML5, CSS3, and ES6+ JavaScript Modules** — zero bundlers, zero build tools.
   - Styled in an **Obsidian Neo-Brutalist** visual system (`#040405` dark surfaces, `#00ff66` / `#ff2a6d` / `#05d9e8` neon accents, `30px` blueprint grid, and tech-cut chamfered polygons).
3. **10-Minute Batch Processing (Build Limit Solution):**
   - New submissions are pushed onto a Firestore queue with a sequential `queueNumber`.
   - Every **10 minutes**, a GitHub Actions workflow (`batch-deploy.yml`) validates queued repos & release assets via the GitHub REST API, compiles static `data/catalog.json` & `data/products/*.json`, commits once, and deploys to GitHub Pages.
   - Public browsing generates **0 Firestore reads**.
4. **Ownership & Moderation:**
   - Submissions where the logged-in GitHub user owns the repository **auto-publish** in the next 10-minute batch.
   - Third-party/community submissions are routed to `needs_review` for admin approval.

---

## Documentation Blueprints

All project specifications and guides live in [`docs/`](./docs/README.md):

- [`docs/PRD.md`](./docs/PRD.md) — Product Requirements Document
- [`docs/TRD.md`](./docs/TRD.md) — Technical Requirements & API Contracts
- [`docs/SDD.md`](./docs/SDD.md) — System Design & Batch Architecture
- [`docs/APP_FLOW.md`](./docs/APP_FLOW.md) — User, Developer & Worker Flows
- [`docs/DATABASE_SCHEMA.md`](./docs/DATABASE_SCHEMA.md) — Firestore Schema & Security Rules
- [`docs/FRONTEND_STYLE_ARCHITECTURE.md`](./docs/FRONTEND_STYLE_ARCHITECTURE.md) — Obsidian Neo-Brutalist UI System
- [`docs/SETUP_GUIDE.md`](./docs/SETUP_GUIDE.md) — Firebase & GitHub OAuth Setup
- [`docs/DEPLOYMENT_GUIDE.md`](./docs/DEPLOYMENT_GUIDE.md) — GitHub Pages & 10-Min Batch Workflow
- [`docs/ROADMAP.md`](./docs/ROADMAP.md) — Implementation Phases
- [`docs/TASK_BREAKDOWN.md`](./docs/TASK_BREAKDOWN.md) — Engineering Task Checklist
- [`docs/FINAL_BROWSER_CHECKLIST.md`](./docs/FINAL_BROWSER_CHECKLIST.md) — Launch QA Checklist
- [`docs/SHOW_HN.md`](./docs/SHOW_HN.md) — Launch Announcement Draft

---

## Repository

- **GitHub:** [`https://github.com/Rohitpvt/GitStore.git`](https://github.com/Rohitpvt/GitStore.git)
- **Primary Branch:** `main`
