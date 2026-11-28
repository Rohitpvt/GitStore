# Application Flow (`APP_FLOW.md`) — GitStore

## 1. Visitor / Downloader Flow
1. User opens `index.html` → views featured apps and latest drops loaded from `data/catalog.json`.
2. User clicks **Explore** (`explore.html`) → filters by category (`Desktop`, `Android`, `CLI`, `Template`), platform (`Windows`, `macOS`, `Linux`, `Android`), or searches by keyword.
3. User clicks a product card → navigates to `product.html?id=<productId>` → loads `data/products/<productId>.json`.
4. User inspects promo screenshots, version, file size, and clicks **Download** → browser downloads the binary directly from `https://github.com/<owner>/<repo>/releases/download/<tag>/<asset>`.

## 2. Developer Submission Flow
1. Developer clicks **Submit App** → redirected to `login.html` if not signed in.
2. Developer signs in with **GitHub OAuth** (Firebase Auth).
3. On `submit.html`, developer pastes repo URL (e.g., `https://github.com/Rohitpvt/Cocoa-Notch.git`).
4. Frontend parses `owner/repo`, calls `api.github.com/repos/{owner}/{repo}/releases`, and populates available release assets (e.g., `Cocoa-Notch-Setup.exe`).
5. Developer fills in Display Name, Tagline, Description, Category, Platforms, and Promo Image URLs (GitHub raw URLs or external URLs).
6. Developer clicks **Submit to Queue**:
   - Firestore transaction increments `queueNumber` and writes `/submissions/{id}` with `status: "queued"`.
   - Redirects to `dashboard.html` showing `Queue #N — Waiting for next 20-min batch`.

## 3. 20-minute Batch Worker Flow
1. GitHub Actions triggers `scripts/process-batch.mjs`.
2. Worker queries Firestore for `status == "queued"` (ordered by `queueNumber ASC`). If none, exits cleanly with `0` commits.
3. For each queued item:
   - Fetches repo & release asset from GitHub API.
   - Validates asset extension (`.exe`, `.apk`, `.zip`, `.dmg`) and download URL.
   - Checks `submitterGithubId === repo.owner.id`:
     - **Match:** Adds/updates `data/products/<id>.json` and `data/catalog.json`, marks `published`.
     - **Mismatch:** Marks `needs_review`.
     - **Failure:** Marks `rejected` with clear error message.
4. Commits updated `data/` files and deploys GitHub Pages.

## 4. Admin Moderation Flow
1. Admin opens `admin.html` (gated by admin UID / GitHub collaborator check).
2. Reviews `needs_review` submissions, verifies repo/asset safety, and clicks **Approve** (re-queues as `approved_for_batch`) or **Reject**.
