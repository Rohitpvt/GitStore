# Product Requirements Document (PRD) — GitStore

## 1. Problem Statement
GitHub is the standard home for open-source and indie software, AI agent skills, and plugins, but it is not designed for end-user software discovery. When a developer ships a compiled `.exe` installer, `.apk` package, `.dmg`/`.AppImage`, `.mcpb` plugin, or `SKILL.md` agent skill, non-technical users struggle to navigate repository trees, tags, and release asset lists.

## 2. Solution
**GitStore** is a public software storefront hosted entirely on **GitHub Pages**. Developers submit a GitHub repository URL (individually or in bulk); GitStore auto-detects metadata and release assets, displays a polished product page with a live rendered `README.md`, SHA-256 + VirusTotal verification, tabbed quick-install snippets, and a direct download or live webpage button.

## 3. Target Personas
1. **Indie Developer / Maintainer:** Wants a clean, shareable store listing for releases, skills, plugins, or web apps without paying for hosting or building a marketing site.
2. **End User / Downloader:** Wants to browse, search, filter by category/platform/tags, inspect live READMEs, verify SHA-256 digests, and download or install with one click.
3. **Store Owner / Moderator (Admin):** Curates featured drops, monitors dead web links, resolves user reports, and reviews third-party community submissions.

## 4. Core Features
- **Static Storefront (`index.html`, `explore.html`, `product.html`, `developer.html`):**
  - Featured Drops, **Weekly Rising** (star-delta velocity + release download ranking), Latest Drops, instant search, category/platform/tag filters, and RSS/JSON feeds.
  - Product detail pages with live rendered GitHub `README.md`, static-fallback repository telemetry, SHA-256 copy + **VirusTotal Scan**, tabbed **`ONE_CLICK_INSTALL`** (`PowerShell`, `cURL`, `GH CLI`, `MCP JSON`, `NPX`, `Skill Clone`, `Git Clone`), self-hosted **SVG README badge**, reviews/replies, and bookmarks.
- **GitHub OAuth Login (`login.html`):** Sign in with GitHub via Firebase Authentication.
- **Single & Bulk Submission (`submit.html`):**
  - Auto-fill metadata, smart primary asset picker (skipping checksums/signatures), `raw.githubusercontent.com` rate-limit fallback, and duplicate repo guard.
  - Supports binary releases (`.exe`, `.msi`, `.apk`, `.dmg`, `.pkg`, `.appimage`, `.deb`, `.rpm`, `.mcpb`, `.vsix`, `.zip`, `.tar.gz`, `.tgz`, etc.), skill/plugin manifests (`SKILL.md`, `plugin.json`), `source-archive.zip`, and live web URLs.
- **Developer Queue, Profile & Archive (`dashboard.html`, `profile.html`, `my-releases.html`):**
  - Real-time GitHub Actions + Firestore queue watcher that auto-reloads `dashboard.html` on publish.
  - Cancel queued items before deployment, **Re-Queue Rejected** with automatic asset re-detection, and browse/manage all releases on `my-releases.html`.
- **20-Min Batch & Daily Sync Workflows:** Automated publishing (`batch-deploy.yml`) and daily release/velocity/link-health syncing (`auto-sync-releases.yml`).
- **Admin Panel (`admin.html`):** Approve/reject `needs_review` community submissions, monitor **Live Web Link Health** (`404`/dead URLs), resolve user reports, and toggle Featured Drops.

## 5. Non-Goals
- No binary hosting or file proxying (all downloads link directly to GitHub Releases / GitHub archives / live web deployments).
- No Firebase Storage image uploads (GitHub raw URLs or external HTTPS image URLs only).
- No paid billing, external PaaS, or custom backend servers.
