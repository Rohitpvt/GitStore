# Product Requirements Document (PRD) — GitStore

## 1. Problem Statement
GitHub is the standard place to host open-source and indie software codebases, but it is not designed for end-user software discovery. When a developer ships a compiled `.exe` installer, `.apk` package, or `.zip`/`.dmg` release (such as `Rohitpvt/Cocoa-Notch`), non-technical users struggle to navigate repository trees, tags, and release asset lists.

## 2. Solution
**GitStore** is a public software storefront hosted entirely on **GitHub Pages**. Developers submit their GitHub repository URL and release asset filename; GitStore displays a polished product page with screenshots, descriptions, platform tags, and a direct download button pointing straight to the author's **GitHub Release** binary.

## 3. Target Personas
1. **Indie Developer / Maintainer:** Wants a clean, shareable store listing for their `.exe`/`.apk`/`.dmg`/`.zip` releases without paying for hosting or building a custom marketing site.
2. **End User / Downloader:** Wants to browse, search, filter by platform/category, preview screenshots, and download verified release binaries with one click.
3. **Store Moderator (Admin):** Reviews third-party/community submissions that were not submitted by the repository owner.

## 4. Core Features
- **Static Storefront (`index.html`, `explore.html`, `product.html`):** Instant search, category filtering, platform badges, promo screenshot gallery, and direct GitHub Release download links.
- **GitHub OAuth Login (`login.html`):** Sign in with GitHub via Firebase Authentication.
- **Product Submission Wizard (`submit.html`):**
  - Paste GitHub repo URL (e.g., `https://github.com/Rohitpvt/Cocoa-Notch.git`).
  - Auto-fetch repo metadata and release assets via GitHub REST API.
  - Pick or enter the target release asset filename (`.exe`, `.apk`, `.zip`, `.dmg`).
  - Add display name, tagline, description, category, platform(s), and GitHub/external promo image URLs.
- **Developer Queue Dashboard (`dashboard.html`):** Displays each submission's sequential `queueNumber`, current status (`queued`, `needs_review`, `published`, `rejected`), and rejection reason if any.
- **20-minute Batch Deployment:** Automatically batches queued submissions every 20 minutes via GitHub Actions to avoid GitHub Pages build rate limits.
- **Admin Moderation (`admin.html`):** Approve or reject `needs_review` community submissions.

## 5. Non-Goals (Launch Scope)
- No binary hosting or file proxying (all downloads link to GitHub Releases).
- No Firebase Storage image uploads (GitHub/external image URLs only).
- No paid billing, external PaaS, or custom backend servers.
