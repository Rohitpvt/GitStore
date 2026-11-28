# Task Breakdown — GitStore

## Phase 0: Documentation & Blueprints
- [x] Create `docs/README.md`, `PRD.md`, `TRD.md`, `SDD.md`, `APP_FLOW.md`
- [x] Create `docs/DATABASE_SCHEMA.md`, `FRONTEND_STYLE_ARCHITECTURE.md`, `SETUP_GUIDE.md`, `DEPLOYMENT_GUIDE.md`
- [x] Create `docs/ROADMAP.md`, `TASK_BREAKDOWN.md`, `FINAL_BROWSER_CHECKLIST.md`, `SHOW_HN.md`
- [x] Create `docs/assets/` and update root `README.md`

## Phase 1: Firebase & Repository Foundation
- [ ] Write `firestore.rules` matching `DATABASE_SCHEMA.md`
- [ ] Create `assets/js/firebase-config.js` template with Firebase Web SDK v10+ modular imports
- [ ] Seed initial `data/catalog.json`, `data/categories.json`, and `data/products/prod-cocoa-notch.json`

## Phase 2: Design System & Storefront UI
- [ ] Implement `assets/css/tokens.css`, `base.css`, `components.css`, `pages.css`
- [ ] Build `index.html` (Hero, featured apps, latest drops, system status bar)
- [ ] Build `explore.html` (Search, category filter, platform filter)
- [ ] Build `product.html` (Promo gallery, release metadata, direct GitHub Release download CTA)

## Phase 3: Auth, Submission Portal & Dashboard
- [ ] Build `login.html` & `assets/js/auth.js` (GitHub OAuth via Firebase Auth)
- [ ] Build `submit.html` & `assets/js/submit.js` (Repo URL parser, live GitHub Releases asset fetcher, promo image preview, atomic `queueNumber` submission)
- [ ] Build `dashboard.html` & `assets/js/dashboard.js` (User's submissions with live queue number & status badges)

## Phase 4: 10-Minute Batch Processor & Deployment
- [ ] Build `scripts/process-batch.mjs` (Firestore query, GitHub API verification, owner vs. third-party check, JSON compilation)
- [ ] Create `.github/workflows/batch-deploy.yml` (`*/10 * * * *` cron + `workflow_dispatch` + GitHub Pages deploy)

## Phase 5: Moderation & Final QA
- [ ] Build `admin.html` for reviewing `needs_review` submissions
- [ ] Complete `FINAL_BROWSER_CHECKLIST.md`
