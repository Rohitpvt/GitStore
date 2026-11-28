# System Design Document (SDD) — GitStore

## 1. High-Level Architecture

```text
+-------------------+        Static JSON (0 DB reads)        +--------------------+
|   End User        | <------------------------------------- |   GitHub Pages     |
|   Browser         |        Direct Binary Download          |   (HTML/CSS/JS +   |
+-------------------+ -------------------------------------> |    data/*.json)    |
                                                             +--------------------+
                                                                       ^
                                                                       | Commit & Deploy
                                                                       | (Every 10 mins)
+-------------------+        GitHub OAuth + Queue Write      +--------------------+
|   Developer       | -------------------------------------> |  GitHub Actions    |
|   Browser         |        (status: "queued", #N)          |  Batch Processor   |
+-------------------+                                        +--------------------+
         |                                                             ^
         v                                                             |
+----------------------------------------------------------------------+
|   Firebase (Auth + Cloud Firestore)                                  |
|   - /users/{uid}                                                     |
|   - /submissions/{submissionId} (Stack/Queue with queueNumber)       |
|   - /system_config/queue_counter                                     |
+----------------------------------------------------------------------+
```

## 2. Core Subsystems

### 2.1 Static-First Storefront
- All public pages (`index.html`, `explore.html`, `product.html`) fetch static JSON from `./data/` using standard `fetch()`.
- No Firebase SDK is loaded on public browsing pages, keeping load times fast and Firestore usage at zero for visitors.

### 2.2 Stack / Queue Batching Engine
To solve GitHub Pages build limits and concurrent write contention:
1. **Enqueue:** `submit.html` runs a Firestore transaction that increments `/system_config/queue_counter.lastNumber` and creates `/submissions/{id}` with `queueNumber` and `status: "queued"`.
2. **Scheduled Sweep:** `.github/workflows/batch-deploy.yml` runs every 10 minutes (`*/10 * * * *`) or via manual `workflow_dispatch`.
3. **Process & Verify:** `scripts/process-batch.mjs` authenticates via `FIREBASE_SERVICE_ACCOUNT` (Admin SDK), queries `status == "queued"` ordered by `queueNumber ASC`, and verifies each repo + release asset via GitHub REST API (`GITHUB_TOKEN`).
4. **Ownership Gate:**
   - **Owner Match:** `githubId == repo.owner.id` → compile into `data/catalog.json` & `data/products/<id>.json`, set Firestore `status: "published"`.
   - **Third-Party:** `githubId != repo.owner.id` → set Firestore `status: "needs_review"`.
   - **Invalid Repo/Asset:** Set Firestore `status: "rejected"` with `rejectionReason`.
5. **Single Commit & Deploy:** If `data/` changed, the workflow commits once to `main` and runs `actions/deploy-pages` to publish the updated storefront.
