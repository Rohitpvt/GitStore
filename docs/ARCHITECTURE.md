# GitStore — Architecture Specification

**Document Version:** 1.14.0  
**Phase:** Phase 0.1.14 — Preparation Fencing, Cleanup Safety & Finalization Integrity  
**Status:** IN_REVIEW — Awaiting Explicit User Approval  
**Data Schema Version:** 1.14.0  

---

## 1. Architectural Philosophy and Invariants

The design of GitStore is governed by seven non-negotiable architectural invariants:

1. **Strict Dual-Platform Confinement:** The entire lifecycle of GitStore—from development and source control to database transactions, background processing, and binary delivery—is confined strictly to **GitHub** and **Firebase**. No tertiary PaaS, serverless function providers (Vercel, AWS Lambda, Netlify), or external relational databases (Supabase, PlanetScale) are permitted. No Firebase Hosting or Cloud Functions are used.
2. **Binary Non-Execution & Non-Hosting:** GitStore is a catalog, discovery engine, and verification broker. GitStore never executes submitted executables, never runs sandboxed code evaluation, and never stores or caches binary payloads inside Git repositories or Firebase Storage.
3. **Static-First Read Architecture & Targeted Free Quotas:** Storefront visitor traffic is 100% decoupled from the transactional database. 100% of anonymous catalog requests terminate at GitHub Pages' static file server (`data/catalog.json`), keeping Cloud Firestore operations reserved strictly for authenticated developer interactions, submission workflows, and background worker state transitions. Operating costs target $0.00/month by remaining strictly within the published free quotas of GitHub and Firebase (Spark Plan) without attached billing accounts.
4. **Zero-Trust Client Boundary & Complete Field Integrity:** The client-side browser is treated as untrusted. No client-side code possesses the authority to grant permissions, verify developers, alter product publication statuses, claim processing leases, or bypass release validation. User profile documents (`/users/{uid}`) are strictly private; public developer metadata is isolated in an explicit public projection (`/public_profiles/{uid}`). In `/submissions/{submissionId}`, client creation is strictly restricted to developer-owned payload fields; worker-managed fields (`validationResults`, `ownershipProof`, `processingLease`, `adminNotes`, `reviewedBy`, `reviewedAt`, `approvedCatalogRevision`, `publishedProductId`) are excluded from client creation allowlists and initialized solely by trusted workers via the Firebase Admin SDK. In `/moderation_requests`, Firestore rules enforce action-specific nested payload schemas and derive target document paths directly from action types and target IDs. Internal collections (`/system_deployments`, `/system_config/deployment_state`, `/system_config/catalog_state`, `/admin_logs`, `/consumed_stepup_nonces`) default to deny for all client access.
5. **Decoupled Privileged Administration via Option A with Nonce Replay Protection:** Normal browser clients never receive Firebase Admin SDK credentials, and client JavaScript cannot mint custom claims. All privileged administrative and moderation operations execute via the privileged **GitHub Actions Batch Worker**, verified authoritatively against **GitStore's own canonical GitHub repository** (`Rohitpvt/GitStore`) collaborator permissions (`role_name === 'admin'` or `'maintain'`). Privileged operations strictly require fresh, interactive GitHub reauthentication (`reauthenticateWithPopup`). **Zero raw OAuth access tokens are stored in Firestore.** The request stores an action-bound payload containing caller UID (`requestedByUid`), immutable numeric GitHub ID (`identities['github.com'][0]`), `auth_time`, action, target document path, action nonce, action-specific payload, and a client-generated `actionHash` (which serves as a client data-integrity checksum, not a cryptographic signature). To prevent nonce reuse across different request documents, worker processing atomically claims the request and reserves the nonce in a dedicated collection `/consumed_stepup_nonces/{nonceHash}` within a single Firestore transaction. The Security Rules enforce a strict 5-minute authentication freshness gate at creation time (`auth_time < 300s`), while worker execution operates on a 30-minute queue TTL from `createdAt`.
6. **Node 24 GitHub Actions Pipeline, Clean Staging & Dedicated Pages Status (`succeed`):** Batch processing workflows execute on official GitHub Actions pinned to Node 24 runtimes (`actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` [v7.0.1], `actions/setup-node@0a44ba7841725637a54e280ec667c276c6cc814e` [v7.1.0], `actions/upload-pages-artifact@56afc609e74202658d3ffba0e8f6dda462b719fa` [v5.0.0], `actions/deploy-pages@d6db90164ac5ed86f2b6aed7e0febac5b3c0c03e` [v5.0.1]). Runner execution requires GitHub Actions Runner `>= v2.327.1`. Native Git CLI operations (`git push`) succeed with default `persist-credentials: true` using the runner's git credential helper. Artifact staging follows a single authoritative procedure: the `site/` staging directory is constructed exclusively from the verified source commit, its digest is recomputed and verified (`stagedDigest === catalogDigest`), and no subsequent workflow step copies from `main`. Step outputs are exported via direct append writes to `$GITHUB_OUTPUT`. GitHub Pages deployment status is verified using the dedicated official endpoint `GET /repos/{owner}/{repo}/pages/deployments/{pages_deployment_id}` checking for `"status": "succeed"`. Fallback commit recovery follows the full GitHub Commits API pagination loop without arbitrary page caps, distinguishes rate-limit or network errors (`INCOMPLETE_SEARCH`) and corrupt manifest blobs (`CANDIDATE_CORRUPT_MANIFEST`) from true missing commits (`EMPTY_SEARCH`), and validates commit SHA formats before shell execution.
7. **Global Generation Fencing, Monotonic Token Preparation Fencing, Safe Cleanup, Lease Renewal & Atomic Finalization:** Deployment publication and submission fan-out follow a strict two-tier architecture anchored by immutable fencing tokens (`preparationEpoch`, `leaseEpoch`):
   - **Tier 1 Publication:** Verifies `fanoutPreparationStatus === 'prepared'`, no lingering preparation lock (`!preparationOwner && !preparationExpiresAt`), valid canonical 64-character hex `workPlanDigest`, generation ordering (`evaluateGenerationOrdering`), and revision monotonicity inside an atomic 3-write transaction.
   - **Tier 2 Fan-Out Execution:** Work is partitioned into bounded child documents (`/system_deployments/{generationId}/fanout_batches/{batchId}`) capped at 400 IDs each (~55 KB << 1 MiB limit).
     - *Epoch-Fenced Work-Plan Preparation (`prepareFanoutBatches`):* Reads authoritative generation state inside atomic transactions anchored by strictly monotonic `preparationEpoch` (`+1` per lock acquisition) plus `preparationOwner`, `preparationDigest`, metadata counts, and 15-minute `preparationExpiresAt`. Cleanup, batch upserts, and final `finalizePreparationLock` transactions all re-assert `preparationOwner === workerExecutionId`, `preparationEpoch === acquiredEpoch`, `fanoutPreparationStatus === 'preparing'`, `preparationDigest === workPlanDigest`, and unexpired lock before committing.
     - *Transaction-Fenced Stale Batch Cleanup (`deleteStaleBatchIfPermitted`):* Paginates via `CLEANUP_PAGE_SIZE = 50` (`orderBy('batchIndex', 'asc')`, `startAfter`). Every stale deletion runs inside a Firestore transaction reading both parent and batch docs, rejecting newer preparation epochs (`batch.preparationEpoch > acquiredEpoch`) and preserving `completed`, `manual_review`, and actively leased batches—even under concurrent `pending` -> `processing` transitions.
     - *Protected Active Batch Contents & Immutability:* Inside `upsertPreparedBatchFenced` transactions, active leased batches fail closed on differing plans (`ACTIVE_BATCH_MUTATION_CONFLICT`); completed batches remain strictly immutable (`COMPLETED_BATCH_CORRUPT_CONFLICT`).
     - *Fenced Fan-Out Execution (`leaseEpoch`), Heartbeat Renewal & Atomic Finalization:* Claim transactions (`acquireGenerationFanoutSlot`, `acquireBatchLease`), Option A `renewBatchLease` (60m ceiling), submission mini-chunk transactions, and atomic batch completion all validate `leaseOwner === workerExecutionId`, `leaseEpoch === activeLeaseEpoch`, eligible parent state, and Global Deployment Fence. Superseded workers abort with zero Firestore writes. `finalizeGenerationIfComplete` commits `status: 'finalized'` only inside ONE transaction proving zero `pending`/`processing`/`manual_review` batches, zero out-of-bounds batches, exact `completed` aggregate count matching `totalFanoutBatches` (detecting missing batches), matching parent scalar counters, and active global sequence.
     - *Fenced Atomic Manual-Review Recovery:* Legitimate 5-retry or `HALT_CONFLICT` failures commit child batch, parent generation, and deterministic `/admin_logs/fanout_mr_{genId}_{batchId}_attempt_{attempts}` in ONE transaction validating ownership/epoch and handling missing parent/child documents safely.
     - *Stable Immutable Reconciler Pagination:* Queries `system_deployments` ordered strictly by immutable `generationSequence` ASC (`limit(10)`, `startAfter(lastGenDoc)`), ensuring status transitions do not shift cursor ordering without claiming false "exactly-once" processing.

---

## 2. Hardened System Architecture Diagram

```mermaid
graph TB
    subgraph ClientLayer["Client Layer (GitHub Pages Static Host)"]
        Visitor["Public Visitor Browser\n(Browse & Download)"]
        Developer["Software Developer Browser\n(Submit & Dashboard)"]
        AdminBrowser["Administrator Browser\n(Admin Dashboard with Action-Bound Proof)"]
        StaticCatalog["Pre-Compiled Static Storefront Data\n(data/catalog.json & products/*.json)"]
    end

    subgraph FirebasePlatform["Platform 2: Firebase Infrastructure (Spark Plan)"]
        FirebaseAuth["Firebase Authentication\n- GitHub OAuth (Popup)\n- Passwordless Magic Link\n- Mandatory GitHub Step-Up Reauth"]
        Firestore["Cloud Firestore Operational Database\n- users/{uid} (Strictly Private; diff().affectedKeys)\n- public_profiles/{uid} (Public Read; worker badges)\n- submissions/{id} (Client Payload Only; No Worker Fields)\n- claim_requests/{id} (Whitelisted Creation)\n- moderation_requests/{id} (Action-Specific Payloads; requestedByUid)\n- consumed_stepup_nonces/{nonceHash} (Internal Replay Ledger; allow false)\n- products/{id}\n- categories/{id}\n- reports/{id} (Authenticated Only; Max 2000 chars)\n- admin_logs/{id} (allow false)\n- system_deployments/{id} (allow false)\n- system_config/deployment_state (allow false)\n- system_config/catalog_state (allow false)\n- system_config/global_settings (Public Read)"]
        SecurityRules["Firestore Security Rules\n- Action-Specific Payload Validation\n- Exhaustive Schema Allowlisting\n- Step-Up Freshness Enforcement (auth_time < 300s)\n- Target Path Pattern Enforcement\n- Internal Collection Default-Deny"]
        AppCheck["Firebase App Check\n- reCAPTCHA Enterprise Web Provider\n- Lazy-Loaded on Auth Pages Only"]
    end

    subgraph GitHubPlatform["Platform 1: GitHub Core Infrastructure"]
        GHPages["GitHub Pages\n- Vanilla HTML5/CSS3/ES6 Storefront\n- Packaged from site/ Staging Directory\n- Direct Static Asset Serving"]
        GHIssues["GitHub Issue Forms\n- Ingestion Queue (.github/ISSUE_TEMPLATE)"]
        GHReleases["Public GitHub Releases\n- Direct External Binaries\n(EXE, MSI, APK, DMG, ZIP, TAR.GZ)"]
        GHREST["GitHub REST API v3\n- Canonical Repo Collaborator Check\n- Upstream Repo, Tag, & Asset Validation\n- Dedicated Pages Deployment Status (status: 'succeed')\n- Commits API with Granular Error Classification"]
        GHWorker["GitHub Actions Batch Worker (Node 24)\n(Scheduled every 10 min + Manual Dispatch)\n- Concurrency Group: github-pages\n- 15-Min Atomic Leases\n- Split Jobs: build-and-commit & deploy-to-pages\n- Node 24 Action Pins: checkout@v5, setup-node@v7, upload-pages-artifact@v5, deploy-pages@v5\n- Single Authoritative Staging into site/\n- Staged Digest Verification\n- Explicit $GITHUB_OUTPUT Bridge\n- 2-Tier Finalization with Stale Abort"]
    end

    %% Read Operations (Pure GitHub Pages - Zero DB Requests)
    Visitor -->|1. Fetch HTML/CSS/JS| GHPages
    Visitor -->|2. Fetch data/catalog.json (CDN)| StaticCatalog
    Visitor -->|3. Click Download Link| GHReleases

    %% Developer Operations
    Developer -->|4. Authenticate| FirebaseAuth
    Developer -->|5. Manage Profile & View Submissions| Firestore
    Developer -->|6. Submit Product (Payload Only)| Firestore
    Developer -.->|7. Optional Issue Submission| GHIssues
    Developer -->|8. Claim Issue Submission| Firestore

    %% Administrator Operations
    AdminBrowser -->|9. Interactive Fresh Step-Up Reauth| FirebaseAuth
    AdminBrowser -->|10. Enqueue Moderation Request with Action-Specific Payload| Firestore

    %% Background Automation Engine (Batch Worker)
    GHWorker -->|11. Ingest Issues & Process Claims| Firestore
    GHWorker -->|12. Validate Submissions & Ownership| GHREST
    GHWorker -->|13. Atomically Claim Request & Reserve Nonce| Firestore
    GHWorker -->|14. Authorize Collaborator on Rohitpvt/GitStore| GHREST
    GHWorker -->|15. Compile Static Catalogs & Single Authoritative Staging| StaticCatalog
    GHWorker -->|16. Commit & Push Catalog to main| GHPages
    GHWorker -->|17. Output Bridge to $GITHUB_OUTPUT| GHWorker
    GHWorker -->|18. Upload Pages Artifact (site/)| GHPages
    GHWorker -->|19. Pre-Deploy Shared Ordering Guard| Firestore
    GHWorker -->|20. Deploy to Pages & Poll Dedicated Status (succeed)| GHREST
    GHWorker -->|21. 2-Tier Transactional Finalization & Stale Abort| Firestore
```

---

## 3. Core Subsystems and Interface Contracts

### 3.1 Interface Contract: Option A Administrator Step-Up Reauthentication & Nonce Ledger

```mermaid
sequenceDiagram
    autonumber
    actor Admin as GitStore Admin
    participant UI as Admin Dashboard (admin.html)
    participant Auth as Firebase Auth
    participant FS as Cloud Firestore
    participant Worker as Actions Batch Worker (Node 24)
    participant GH as GitHub REST API (Rohitpvt/GitStore)

    Admin->>UI: Select Moderation Action (e.g. APPROVE_SUBMISSION)
    UI->>Auth: reauthenticateWithPopup(auth.currentUser, new GithubAuthProvider())
    Auth-->>UI: Fresh ID token returned (auth_time updated)
    UI->>UI: Validate action-specific payload schema
    UI->>UI: Compute actionHash = SHA256(action:targetDocumentPath:actionNonce:authTime)
    UI->>FS: Create /moderation_requests/{id} (Rules enforce auth_time < 300s & validModerationPayload)
    Note over UI: Zero raw OAuth access tokens written to database
    Note over Worker: Worker executes scheduled batch cycle
    Worker->>FS: Query pending moderation requests (age < 30m)
    Worker->>FS: Atomic Transaction: Claim request AND write /consumed_stepup_nonces/{nonceHash}
    Note over Worker: If nonce document exists -> ABORT with NONCE_ALREADY_CONSUMED
    Worker->>Worker: Assert actionHash === expected checksum (data-integrity check)
    Worker->>Worker: Validate targetDocumentPath matches canonical target mapping
    Worker->>Worker: Validate action-specific payload fields independently
    Worker->>Auth: admin.auth().getUser(requestedByUid) -> verify provider 'github.com' & numeric ID
    Worker->>GH: GET /repos/Rohitpvt/GitStore/collaborators/{login}/permission
    GH-->>Worker: HTTP 200 (role_name: 'admin' or 'maintain')
    Worker->>FS: Apply moderation action to target document
    Worker->>FS: Update /moderation_requests/{id} status = 'completed'
    Worker->>FS: Increment /system_config/catalog_state latestRequestedRevision
```

#### Consistent Nonce Reservation Transaction (`scripts/processor/moderation-handler.js`)
```javascript
const req = requestDoc.data();
const nonceHash = crypto.createHash('sha256').update(req.stepUpProof.actionNonce).digest('hex');
const nonceRef = db.collection('consumed_stepup_nonces').doc(nonceHash);
const requestRef = db.collection('moderation_requests').doc(requestId);

await db.runTransaction(async (transaction) => {
  const nonceDoc = await transaction.get(nonceRef);
  if (nonceDoc.exists) {
    throw new Error('NONCE_ALREADY_CONSUMED: Step-up action nonce has already been consumed.');
  }

  const freshReqDoc = await transaction.get(requestRef);
  if (!freshReqDoc.exists || freshReqDoc.data().status !== 'pending') {
    throw new Error('REQUEST_UNAVAILABLE: Moderation request is missing or already leased.');
  }

  transaction.set(nonceRef, {
    nonceHash,
    requestId,
    requestedByUid: req.requestedByUid,
    action: req.action,
    targetDocumentPath: req.targetDocumentPath,
    workerRunId: String(process.env.GITHUB_RUN_ID),
    consumedAt: FieldValue.serverTimestamp()
  });

  transaction.update(requestRef, {
    status: 'processing',
    processedByWorkerRunId: String(process.env.GITHUB_RUN_ID),
    updatedAt: FieldValue.serverTimestamp()
  });
});
```

---

### 3.2 Interface Contract: Action-Specific Moderation Payload Schemas & Target Binding

To prevent injection of arbitrary nested parameters into privileged commands:

1. **`APPROVE_SUBMISSION`:**
   - Target: `submissions/${targetId}` (where `targetId` matches `^[a-zA-Z0-9_-]+$`)
   - Permitted payload keys: `['reviewNotes']`
   - `reviewNotes`: optional string, max 1000 characters.

2. **`REJECT_SUBMISSION`:**
   - Target: `submissions/${targetId}`
   - Permitted payload keys: `['rejectionReason', 'reviewNotes']`
   - `rejectionReason`: required string, min 10, max 1000 characters.
   - `reviewNotes`: optional string, max 1000 characters.

3. **`VERIFY_DEVELOPER`:**
   - Target: `public_profiles/${targetId}` or `users/${targetId}`
   - Permitted payload keys: `['verificationReason', 'evidenceUrl']`
   - `verificationReason`: required string, min 10, max 500 characters.
   - `evidenceUrl`: optional string, max 200 characters.

4. **`REVOKE_DEVELOPER`:**
   - Target: `public_profiles/${targetId}` or `users/${targetId}`
   - Permitted payload keys: `['revocationReason']`
   - `revocationReason`: required string, min 10, max 500 characters.

5. **`DELIST_PRODUCT`:**
   - Target: `products/${targetId}` (where `targetId` matches `^prod_[0-9]+_[a-z0-9-]+$`)
   - Permitted payload keys: `['delistReason', 'noticePeriodDays']`
   - `delistReason`: required string, min 10, max 1000 characters.
   - `noticePeriodDays`: optional number, min 0, max 30.

6. **`FEATURE_PRODUCT`:**
   - Target: `products/${targetId}`
   - Permitted payload keys: `['featuredRank', 'featureNotes']`
   - `featuredRank`: required number, min 1, max 100.
   - `featureNotes`: optional string, max 500 characters.

---

### 3.3 Interface Contract: Single Authoritative Staging & Case B Provenance

Artifact provenance guarantees that every deployed artifact corresponds exactly to the catalog files committed at `catalogCommitSha`:

1. **Clean Staging:** The worker purges any existing staging directory: `rm -rf site/ && mkdir -p site/data site/assets`.
2. **Exact Commit Extraction:** In Case B recovery, static storefront pages and catalog files are extracted directly from the verified commit using `git archive ${gen.catalogCommitSha} ... | tar -x -C site/`.
3. **Canonical Digest Verification:** The worker recomputes `stagedDigest = computeCatalogDigest('site/data')` and asserts `stagedDigest === gen.catalogDigest`. Any discrepancy immediately deletes `site/` and aborts.
4. **Canonical Digest Contract (`computeCatalogDigest`):** The catalog digest helper takes `catalogDataRoot` (e.g. `'data'` during normal compilation, or `'site/data'` during staging verification). It processes `catalog.json`, `categories.json`, and `products/*.json` (sorted lexicographically by relative path), and strictly excludes `deployment-manifest.json`, HTML, CSS, JS, images, and non-JSON assets.
5. **No Post-Staging Workspace Copies:** The workflow does **not** execute any copy commands from the workspace root into `site/` after staging. The verified staging directory is preserved untouched until upload.

---

### 3.4 Interface Contract: GitHub Actions Output Bridge & Cross-Job Handoff

```mermaid
flowchart LR
    subgraph Job1["Job 1: build-and-commit (Node 24)"]
        P1["reconcilePublishedState()"] -->|emitStepOutput()| GO["$GITHUB_OUTPUT"]
        GO --> O1["outputs:\n- commit_needed\n- deploy_needed\n- generation_id\n- generation_sequence\n- catalog_commit_sha (resolved)\n- catalog_digest\n- captured_revision"]
        O1 --> COND_COMMIT{"if: commit_needed == 'true'"}
        COND_COMMIT --> COMMIT["git commit data/ & git push origin main"]
        COMMIT --> RESOLVE["resolve-sha step"]
        O1 --> UP["actions/upload-pages-artifact@v5.0.0\n(path: site/)"]
    end

    subgraph Job2["Job 2: deploy-to-pages (Node 24)"]
        O1 -->|needs.build-and-commit.outputs| COND{"if: deploy_needed == 'true'"}
        COND --> GUARD["scripts/processor/pre-deploy-guard.js\n(evaluateGenerationOrdering)"]
        GUARD --> DP["actions/deploy-pages@v5.0.1\n(environment: github-pages)"]
        DP --> FIN["2-Tier Finalization & Fan-Out Recovery\n(with Stale Abort & Cursor Resumption)"]
    end
```

#### Decision Separation & SHA Preservation Contract

| Scenario | `commit_needed` | `deploy_needed` | Action in Job 1 | Authoritative `catalog_commit_sha` Exported |
|---|---|---|---|---|
| **New Catalog Generation** | `true` | `true` | Commits `data/` to `main`, captures `git rev-parse HEAD`. | Newly generated Git commit SHA from `commit` step. |
| **Case B Recovery** | `false` | `true` | **No commit created.** Staging built from recovered commit. | Recovered commit SHA preserved unchanged. |
| **Storefront Up-to-Date** | `false` | `false` | No commit or upload. Job 2 skipped. | N/A (`deploy_needed == 'false'`). |
| **Stale / Conflicted** | `false` | `false` | Aborted. Job 2 skipped. | N/A (`deploy_needed == 'false'`). |

#### Output Adapter Implementation
```javascript
import fs from 'node:fs';

export function emitStepOutput(name, value) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) {
    console.warn(`[WARN] GITHUB_OUTPUT not set. Step output '${name}' not exported.`);
    return;
  }
  const strValue = String(value);
  if (strValue.includes('\n') || strValue.includes('\r')) {
    throw new Error(`SECURITY_ERROR: Step output '${name}' contains newline characters`);
  }
  fs.appendFileSync(outputPath, `${name}=${strValue}\n`, 'utf8');
}
```

---

### 3.5 Interface Contract: Node 24 Action Runtime Compatibility & Permissions

#### Official GitHub Actions Permissions Configuration
All unsupported permission keys (including `metadata: read`) are purged from workflow YAML:

| Job | Declared Permissions | Purpose | Official Documentation Source |
|---|---|---|---|
| `build-and-commit` | `contents: write` | Pushes compiled catalog JSON and manifest to `main`. Repository metadata read is granted implicitly by default. | GitHub Docs: Automatic token authentication / Permissions for the GITHUB_TOKEN |
| `deploy-to-pages` | `pages: write`<br>`id-token: write`<br>`contents: read` | Creates Pages deployment via API, mints OIDC JWT for authentication, and reads repository files. | GitHub Docs: Using environments for deployment / Pages permissions |

*(Note: YAML permissions syntax conforms to GitHub Actions workflow schema documentation. No live validator was executed against a live runner since the workflow is currently a design specification).*

#### Verified Action Release Metadata & Version Justification

| Action Name | Target Release | Verified 40-Character Commit SHA | Runtime Type (`action.yml`) | Minimum Runner Version | Interoperability & Version Justification |
|---|---|---|---|---|---|
| `actions/checkout` | `v7.0.1` | `3d3c42e5aac5ba805825da76410c181273ba90b1` | `runs.using: 'node24'` | `v2.327.1` | **Upgraded to v7.0.1:** Native Node 24 runner execution; Git credential helper in `$RUNNER_TEMP` preserves native `git push origin main` compatibility with `persist-credentials: true` (ADR-18). |
| `actions/setup-node` | `v7.1.0` | `949feb2413d6458794dcd2491c4babbbce0c15c1` | `runs.using: 'node24'` | `v2.327.1` | Executes on Node 24; configures project Node 24. |
| `actions/upload-pages-artifact` | `v5.0.0` | `fc324d3547104276b827a68afc52ff2a11cc49c9` | `runs.using: 'composite'` | `v2.327.1` | **Dependency Correction:** Delegates internally to `actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a # v7.0.1` (NOT `v4`). Packages `site/` into `artifact.tar`. |
| `actions/deploy-pages` | `v5.0.1` | `368f82528645a54fb793d4d04e342629a3f51346` | `runs.using: 'node24'` | `v2.327.1` | Native Node 24 deployment to GitHub Pages via OpenID Connect (OIDC). Fully compatible with upload artifact v5. |

*(Evidence Classification: Action metadata and SHAs are DOCUMENTATION_VERIFIED; live execution on `Rohitpvt/GitStore` is PENDING_INTEGRATION_TEST).*

---

### 3.6 Interface Contract: Transactional Generation Ordering, 2-Tier Finalization & Fan-Out Recovery

#### 3.6.1 Transactional Pre-Read & Ordering Verification (Tier 1)
Inside `db.runTransaction`:
1. Read `/system_config/catalog_state`
2. Read `/system_config/deployment_state`
3. Read `/system_deployments/{generationId}`
(All reads precede any writes).

Evaluate:
`evaluateGenerationOrdering(freshGen.generationSequence, freshGen.generationId, deployState.latestPublishedSequence, deployState.latestPublishedGenerationId)`

- If `REJECT_STALE`: Throws error. Finalization aborts immediately. Generation marked `stale_aborted`.
- If `HALT_CONFLICT`: Throws fatal sequence collision error.
- If `ALLOW_IDEMPOTENT` or `ALLOW_NEW`:
  - Assert `freshGen.capturedRevision >= catalogState.latestPublishedRevision` (stale revision check).
  - Assert `freshGen.capturedRevision <= catalogState.latestRequestedRevision` (future revision anomaly check).
  - Write 1: Update `/system_config/deployment_state`.
  - Write 2: Update `/system_config/catalog_state`.
  - Write 3: Update `/system_deployments/{generationId}` (`status: 'published'`, `reconciliationStatus: 'fanout_pending'`, `submissionFanoutStatus: 'pending'`, `completedSubmissionCount: 0`, `completedFanoutBatches: 0`, `fanoutAttempts: 0`).

#### 3.6.2 Bounded Fan-Out Subcollections & Global Generation-Fenced Submission Fan-Out (Tier 2)
To strictly respect Firestore's 1 MiB document limit, 500-write transaction limits, and project read/write quotas, submission fan-out work is partitioned into bounded subcollections governed by a global generation fence:

- **Bounded Storage Schema (`/system_deployments/{generationId}/fanout_batches/{batchId}`):**
  - Submission IDs are never stored in an unbounded array on the parent document.
  - Work is partitioned into deterministic subcollection documents (`batch_00000`, `batch_00001`, ...) containing at most 400 submission IDs.
  - **Conservative Document Sizing:** Maximum submission ID length is strictly bounded at 128 characters. With 400 IDs, string payload occupies $\approx 51.2\text{ KB}$, plus JSON overhead $\approx 3.8\text{ KB}$, yielding $\approx 55\text{ KB}$ total document size ($\approx 5.37\%$ of Firestore's 1 MiB limit). Absolute claims of "infinite horizontal scalability" are replaced with quota-aware engineering limits (Firestore quotas, 1 write/sec per document, Actions 6-hour execution caps).
  - Parent document `/system_deployments/{generationId}` retains strictly bounded $O(1)$ scalar summary fields:
    ```typescript
    interface SystemDeploymentSummary {
      fanoutPreparationStatus: 'pending' | 'preparing' | 'prepared'; // Must be 'prepared' before Tier 1 publication
      preparationOwner: string | null;
      preparationEpoch: number; // Strictly monotonic fencing token (+1 per claim)
      preparationExpiresAt: FirebaseFirestore.Timestamp | null;
      preparationDigest?: string | null;
      workPlanDigest: string | null;
      expectedSubmissionCount: number;
      completedSubmissionCount: number;
      submissionFanoutStatus: 'pending' | 'in_progress' | 'completed' | 'partial' | 'failed' | 'manual_review';
      totalFanoutBatches: number;
      completedFanoutBatches: number;
      fanoutAttempts: number;
      lastFanoutAttemptAt?: FirebaseFirestore.Timestamp | null;
      lastFanoutError?: string | null;
    }
    ```

- **Concurrency-Safe Work-Plan Preparation (`prepareFanoutBatches`):**
  - **Fresh Generation Read, Monotonic Epoch & Atomic Final Boundary:** Never relies on stale `genData` passed into the function; `acquirePreparationLock` reads authoritative generation state and claims a 15-minute lock stamped with an immutable monotonic counter `preparationEpoch` (`+1` per acquisition), `preparationOwner`, `preparationDigest`, and work-plan metadata. Every stale cleanup (`deleteStaleBatchIfPermitted`), batch write (`upsertPreparedBatchFenced`), and final preparation commit (`finalizePreparationLock`) transactionally asserts `preparationOwner === workerExecutionId`, `preparationEpoch === acquiredEpoch`, `fanoutPreparationStatus === 'preparing'`, `preparationDigest === workPlanDigest`, and `preparationExpiresAt > now`. An expired/superseded worker can never finalize preparation.
  - **Fail-Closed Producer:** Strictly validates every input submission ID format (`^sub_[a-zA-Z0-9_-]{8,128}$`). Never silently filters or drops malformed IDs; throws `INVALID_SUBMISSION_ID_ABORT` immediately upon encountering any invalid ID.
  - **Deterministic Sorting & Mandatory Canonical Work-Plan Digest:** Deduplicates valid IDs via Set and sorts lexicographically, guaranteeing identical partition boundaries across all worker runs. Computes a canonical 64-character hex SHA-256 digest: `workPlanDigest = sha256("workplan:v1:" + genId + ":" + sortedUniqueIds.join(','))`. Validates that the digest matches `/^[0-9a-f]{64}$/`. Prepared generations with missing or malformed digests fail closed (`PREPARED_DIGEST_MISSING_OR_INVALID_ABORT`).
  - **Idempotent Retry Deep Verification:** If parent generation is already marked `fanoutPreparationStatus === 'prepared'`, the worker asserts `workPlanDigest` matches (failing closed with `WORKPLAN_MUTATION_CONFLICT` on mismatch) and performs deep paginated readback verification of all persisted child batch documents before returning idempotently.
  - **Protected Active Batch Contents & Completed Immutability:** When preparing child batch documents, existing documents are inspected. If a batch is actively leased (`status === 'processing'` with valid unexpired lease), the worker verifies existing `submissionIds` and `batchDigest` match the expected plan; any mismatch fails closed as `ACTIVE_BATCH_MUTATION_CONFLICT` (active batches are NEVER rewritten). If a batch is already `status === 'completed'`, it is strictly immutable; digest mismatch throws `COMPLETED_BATCH_CORRUPT_CONFLICT`.
  - **Bounded Transaction-Fenced Stale Batch Cleanup:** Scans using bounded cursor pagination (`CLEANUP_PAGE_SIZE = 50`, `orderBy('batchIndex', 'asc')`, `startAfter`). Each stale deletion executes `deleteStaleBatchIfPermitted` inside a Firestore transaction re-reading both parent generation and target batch: aborting on parent ownership/epoch loss, refusing to delete batches stamped by newer preparation epochs (`batch.preparationEpoch > acquiredEpoch`), and strictly preserving `completed`, `manual_review`, and actively leased batches—even if a batch transitions `pending` -> `processing` between the outer query and deletion transaction.
  - **Bounded Deep Readback Verification:** Deep readback verification is paginated in chunks of 50 batches, asserting `generationId`, `batchIndex`, `batchId`, `expectedCount`, `batchDigest`, and element-by-element equality of stored `submissionIds` arrays across all batches.
  - **Atomic Preparation & Tier 1 Ordering Invariant:** `finalizePreparationLock` commits `fanoutPreparationStatus: 'prepared'`, commits `workPlanDigest`, and clears lock fields only inside a fenced transaction verifying all invariants. **Tier 1 publication requires `fanoutPreparationStatus === 'prepared'`, unlocked ownership fields, and valid `workPlanDigest`.**

- **Fail-Closed Product & Moderation Revision Validation:**
  - Inside the mini-chunk transaction, each submission is strictly evaluated:
    1. **Submission Status Guard:** Must be `approved` or `published`.
    2. **Strict Moderation Revision Fence:** Verifies `typeof sub.approvedCatalogRevision === 'number' && Number.isInteger(sub.approvedCatalogRevision) && sub.approvedCatalogRevision > 0`. Submissions with missing, null, malformed, or non-positive approval revisions fail closed (`skipped_invalid_approval_revision`). Verifies `sub.approvedCatalogRevision <= genData.capturedRevision`. If a submission was modified or re-approved after generation capture, it is skipped (`skipped_post_capture_reapproval`) to prevent publishing stale catalog snapshots.
    3. **Fail-Closed Product-Level Status Check:** Reads `/products/{targetProductId}`.
       - Missing product document fails closed (`skipped_product_not_found`) and NEVER results in publication.
       - Target product status `delisted` fails closed (`skipped_product_delisted`) and is never reactivated or published.
       - Target product status `flagged` fails closed (`skipped_product_flagged`) and is never published.
       - Target product ID mismatch fails closed (`skipped_invalid_product_id`).
       - Product status MUST be `active` to permit publication.
    4. **Submission Monotonic Sequence & Conflict Guard:**
       - If $sub.publishedGenerationSequence > genSeq$: skip stale update (`skipped_newer_generation_already_applied`).
       - If $sub.publishedGenerationSequence === genSeq$ and $sub.publishedGenerationId !== genId$: fail closed with `HALT_CONFLICT`.
       - If $sub.publishedGenerationSequence === genSeq$ and $sub.publishedGenerationId === genId$ and $sub.status === 'published'$: idempotent no-op (`already_completed`).
       - If $sub.publishedGenerationSequence < genSeq$: execute write to update status, generation ID, sequence, and product ID.

- **Transactional Distributed Lease Protocol with Heartbeat Renewal (Option A):**
  - Replaces racy check-then-set operations with atomic transactions (`acquireBatchLease`).
  - Worker generates a unique execution identifier: `${GITHUB_RUN_ID}_${GITHUB_RUN_ATTEMPT}_${crypto.randomUUID()}`.
  - An atomic transaction reads the batch document. If the batch is `completed` or `manual_review`, or if an active lease (`leaseExpiresAt > now`) is held by a differing worker, acquisition fails gracefully.
  - Upon acquisition, the transaction atomically sets `status: 'processing'`, `leaseOwner: workerExecutionId`, `leaseAcquiredAt`, and an initial 15-minute lease expiry `leaseExpiresAt: now + 15m`.
  - **Option A Heartbeat Lease Renewal (`renewBatchLease`):** Before executing each mini-chunk, the worker checks remaining lease time. If remaining time is under 5 minutes (`remainingMs < 300,000`), the worker executes a transactional lease renewal:
    1. *Atomic Ownership Check:* Verifies `leaseOwner === workerExecutionId`. A superseded worker whose lease was reclaimed by another worker cannot renew its old lease.
    2. *Lease Expiry Check:* Verifies `leaseExpiresAt > now`.
    3. *Maximum Permitted Extension Window:* Caps total continuous lease duration at 60 minutes from `leaseAcquiredAt`. Exceeding this ceiling aborts with `MAX_LEASE_WINDOW_EXCEEDED` to prevent zombie indefinite execution.
    4. *Extension:* Atomically advances `leaseExpiresAt = now + 15m` and updates `lastHeartbeatAt = now`.
    5. *Renewal Failure Abort:* If lease renewal fails, the worker immediately aborts (`LEASE_RENEWAL_LOST_ABORT`) and exits without committing batch completion or writing uncommitted submissions.
  - **In-Flight Lease Verification:** Every mini-chunk transaction re-reads the batch document and asserts `leaseOwner === workerExecutionId` and `leaseExpiresAt > now`. If the lease was lost or expired, the worker aborts with `LEASE_LOST_ABORT` / `LEASE_EXPIRED_ABORT`.
  - **Atomic Batch Completion:** The completion transaction verifies `leaseOwner === workerExecutionId` and `leaseExpiresAt >= now` before marking `completed`, clearing lease fields, and incrementing parent generation counters.
  - **Concurrency Interplay:** GitHub Actions workflow-level concurrency group `github-pages` serializes routine execution, while the Firestore distributed lease protects against orphan runners, delayed terminations, manual re-runs, and split-brain executions.

- **Pure Transaction Callbacks & Accurate Counter Accounting:**
  - Firestore transaction callbacks execute multiple times during contention. To prevent counter inflation and duplicate logging, **zero outer variables are mutated inside the callback**.
  - The callback computes `{ chunkCompleted, chunkSkipped }` locally and returns it.
  - Caller accumulates into batch counters **only after** `db.runTransaction` resolves successfully.

- **Atomic Child/Parent Manual-Review Recovery with Deterministic Audit Logging:**
  - When batch retries reach 5 attempts or encounter fatal halt conflicts (`HALT_CONFLICT`), the worker triggers a single atomic transaction (`db.runTransaction`) that reads all target documents before writes:
    1. Reads parent generation document `/system_deployments/{generationId}`.
    2. Reads active child batch document `/system_deployments/{generationId}/fanout_batches/{batchId}` (if present).
    3. Reads deterministic audit log document `/admin_logs/fanout_mr_{genId}_{batchId}_attempt_{attempts}`.
    4. Updates active child batch (`status: 'manual_review'`, lease cleared, `lastError`, `failedAt`).
    5. Updates parent generation (`submissionFanoutStatus: 'manual_review'`, `reconciliationStatus: 'manual_review'`, `manualReviewAt`).
    6. Writes immutable audit log record to `/admin_logs` with deterministic event ID `fanout_mr_{genId}_{batchId}_attempt_{attempts}` (idempotent across transaction retries).
  - Manual-review recovery cannot silently succeed without its audit record; both commit atomically.
  - The startup reconciler query filters specifically for `['pending', 'in_progress', 'partial']`, permanently preventing broken manual-review batches from causing infinite retry storms.
  - Administrators resolve manual reviews via the Step-Up authenticated moderation workflow (`/moderation_requests`).

- **Concurrency-Safe Atomic Generation Finalization (`finalizeGenerationIfComplete`):**
  - Replaces un-transactional query-then-update finalization with ONE atomic Firestore transaction reading `/system_deployments/{generationId}`, `/system_config/deployment_state`, non-completed batch query (`status in ['pending', 'processing', 'manual_review']`), out-of-bounds batch query (`batchIndex >= totalFanoutBatches`), and `completed` batch `.count()` aggregate.
  - Refuses finalization if any batch is `manual_review`/`pending`/`processing`, if any batch is missing (`completedCount !== totalFanoutBatches`), if parent counters mismatch (`completedFanoutBatches !== totalFanoutBatches` or `completedSubmissionCount !== expectedSubmissionCount`), or if parent/global state was superseded. Fully idempotent if already `finalized`.

- **Fenced Worker Error Isolation (`leaseEpoch` & `isFencingOrSupersededError`):**
  - Every `executeSubmissionFanout` mutation (`acquireGenerationFanoutSlot`, `acquireBatchLease`, `renewBatchLease`, mini-chunk writes, batch completion, and error/retry recovery) validates both parent eligibility + Global Deployment Fence + `(leaseOwner === workerExecutionId && leaseEpoch === activeLeaseEpoch)` inside its transaction.
  - Superseded or fenced workers perform **zero Firestore writes** in error paths—never modifying submissions, parent counters, newer leases, `manual_review` state, or `/admin_logs`. Legitimate fatal failures protect completed/newer batches and gracefully handle missing parent/child documents inside one atomic transaction.

- **Bounded Batch & Immutable Reconciler Pagination:**
  - Batch queries employ bounded pagination with `.limit(10)`, `.orderBy('batchIndex', 'asc')`, and `.startAfter(lastBatchDoc)`. Memory consumption is $O(1)$ regardless of subcollection size.
  - In `reconcilePublishedState`, parent generation discovery uses stable cursor pagination ordered strictly by immutable `generationSequence` ASC:
    `.where('status', '==', 'published').where('submissionFanoutStatus', 'in', ['pending', 'in_progress', 'partial']).orderBy('generationSequence', 'asc').limit(10).startAfter(lastGenDoc)`
  - **State Transitions During Traversal:** Because `generationSequence` is immutable, status transitions (`pending` -> `in_progress` -> `completed`) do not shift a document's position in cursor ordering, eliminating record skipping. Already completed generations are excluded by the status filter on subsequent pages.
  - **Multi-Run Scheduled Sweeps:** Scheduled GitHub Actions runs (cron every 15 minutes) start a fresh cursor traversal from sequence 0, recovering any generations that remained partial or pending due to runner preemption, without claiming false "exactly-once" processing in a single scan.
  - Required composite indexes:
    - `system_deployments` (`status` ASC, `submissionFanoutStatus` ASC, `generationSequence` ASC)
    - `fanout_batches` (`status` ASC, `batchIndex` ASC; `leaseExpiresAt` ASC, `batchIndex` ASC)

---

### 3.7 Interface Contract: Commit Recovery Granular Error Classification

During startup commit recovery, candidate commit inspections on the GitHub Commits & Contents API distinguish benign candidate mismatches from critical search interruptions and manifest corruptions:

| Event / Error | HTTP Status / Exception | Classification | Operational Behavior |
|---|---|---|---|
| Manifest file not in candidate commit | `404 Not Found` | `CANDIDATE_NO_MANIFEST` | **Benign candidate skip.** Normal for non-catalog commits. Continue inspecting next candidate. |
| Authentication failure / invalid token | `401 Unauthorized` | `API_AUTH_ERROR` | **Fatal error.** Abort commit scan immediately. Retain generation in `pending_retry`. Alert admin. |
| Permissions error or abuse rate limit | `403 Forbidden` | `API_PERMISSION_OR_RATE_LIMIT` | **Search Incomplete.** Retain generation in `pending_retry`. Do not declare empty. |
| Primary API rate limit reached | `429 Too Many Requests` | `API_RATE_LIMIT` | **Search Incomplete.** Retain generation in `pending_retry`. Do not declare empty. |
| Upstream gateway / server error | `500` / `502` / `503` / `504` | `API_SERVER_ERROR` | **Search Incomplete.** Retain generation in `pending_retry`. Do not declare empty. |
| Network timeout / connection reset | `ETIMEDOUT` / `ECONNRESET` | `NETWORK_ERROR` | **Search Incomplete.** Retain generation in `pending_retry`. Do not declare empty. |
| Malformed JSON / parsing failure | `SyntaxError` (invalid JSON) | `CANDIDATE_CORRUPT_MANIFEST` | **Corrupt candidate.** Set `hasCorruptCandidates = true`. Route to `manual_review` if no match. |
| Missing payload content | `fileContentRes.data.content == null` | `API_MALFORMED_RESPONSE` | **Search Incomplete.** Retain generation in `pending_retry` or route to `manual_review`. |
| Complete scan with 0 matches & 0 errors | All pages inspected cleanly | `EMPTY_SEARCH` | Declared **ONLY** when search completes with zero network/API interruptions and zero corrupt candidates. Mark `abandoned`. |

---

## 4. Architectural Decision Records (ADRs)

### ADR-01 to ADR-14: Preserved & Reconciled
- Core principles (Dual-platform confinement, zero binary execution, static-first catalog, passwordless authentication, canonical repository authorization, asynchronous claiming, deterministic entity IDs, reCAPTCHA Enterprise quotas, public profile privacy) remain invariant.

### ADR-15: Action-Bound Step-Up Proof, Action-Specific Payloads & Nonce Ledger
- **Status:** Accepted (Phase 0.1.8 Reconciled)
- **Decision:** Admin step-up authentication enforces fresh GitHub credentials (`auth_time < 300s`, `sign_in_provider == 'github.com'`). Zero raw tokens stored. Requests use `requestedByUid` consistently. Firestore Security Rules enforce action-specific payload schemas and target binding. Worker atomically leases requests and reserves nonces in `/consumed_stepup_nonces/{nonceHash}`. `actionHash` classified as client data-integrity checksum.

### ADR-16: 12-State Recovery Machine, Case B SHA Preservation & Unified Digest Scope
- **Status:** Accepted (Phase 0.1.9 Reconciled)
- **Decision:** Dedicated Pages status endpoint verified for `"status": "succeed"`. Case B staging is constructed cleanly from exact source commit and verified via `computeCatalogDigest('site/data') === gen.catalogDigest`. The catalog digest contract (`computeCatalogDigest(catalogDataRoot)`) evaluates `catalog.json`, `categories.json`, and `products/*.json` while strictly excluding `deployment-manifest.json` and static web assets.

### ADR-17: Transactional Generation Ordering, Bounded Fan-Out Subcollections & Conditional Monotonic Submission Fan-Out
- **Status:** Accepted (Phase 0.1.10 Reconciled)
- **Decision:** Database finalization transaction reads `catalog_state`, `deployment_state`, and generation record before any writes, evaluating `evaluateGenerationOrdering` and revision monotonicity. Stale generations abort immediately. To eliminate unbounded arrays on `/system_deployments/{generationId}`, submission fan-out work is stored in bounded deterministic subcollections (`/system_deployments/{generationId}/fanout_batches/{batchId}`) capped at 400 IDs each (~55 KB << 1 MiB limit). Parent document stores only $O(1)$ scalar summary counters.

### ADR-18: Valid Actions Permissions, SHA Preservation, Action Metadata, $GITHUB_OUTPUT Bridge & Official Actions Checkout v7.0.1
- **Status:** Accepted (Phase 0.1.10 Reconciled)
- **Decision:** GitHub Actions workflow permissions strictly purged of unsupported keys (`metadata: read`). Decision flags `commit_needed` and `deploy_needed` are decoupled, preventing Case B recovery from overwriting its recovered commit SHA. Step outputs exported via direct append writes to `$GITHUB_OUTPUT`. Workflow checkout upgraded to official `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (`v7.0.1`), running natively on Node 24 (runner `>= v2.327.1`). Official documentation confirms native Git CLI operations (`git push`) succeed with default `persist-credentials: true` via runner git credential helper configuration, superseding prior claims regarding `.git/config`.

### ADR-19: Granular Commit Inspection Error Classification & Corrupt Manifest Quarantine
- **Status:** Accepted (Phase 0.1.10 Reconciled)
- **Decision:** The reconciler implements an explicit error classifier function (`classifyCommitInspectionError`). Strictly HTTP 404 for missing manifest blobs is treated as a benign candidate skip (`CANDIDATE_NO_MANIFEST`). All authentication failures (401), rate limits (403, 429), server errors (5xx), network timeouts, connection resets, and malformed responses are classified as incomplete/fatal search interruptions, preserving the generation in `pending_retry`. Malformed manifest JSON is quarantined as `CANDIDATE_CORRUPT_MANIFEST`, setting `hasCorruptCandidates = true`. `EMPTY_SEARCH` can only be declared after a full, successful history scan with zero network/API interruptions and zero corrupt candidates; otherwise, the generation routes to `manual_review`.

### ADR-20: Exhaustive Nested productData Schema Enforcement in Rules and Authoritative Worker Validation
- **Status:** Accepted (Phase 0.1.11 Reconciled)
- **Decision:** Explicitly distinguishes Firestore Security Rules structural validation from trusted worker authoritative checks:
  1. *Version:* Rules enforce bounded string pattern (`1-32` chars, safe regex); trusted worker authoritatively parses SemVer 2.0.0.
  2. *License:* Rules enforce bounded string (`1-50` chars); trusted worker validates against official SPDX License List.
  3. *Supported Platforms:* Rules enforce list bounds (1-6 items), `hasOnly(['windows', 'macos', 'linux', 'android', 'ios', 'web'])`, and non-duplication (`arePlatformsUnique`); worker validates exact set uniqueness.
  4. *Repository & Release Consistency:* Rules enforce `repoUrl == 'https://github.com/' + repoOwner + '/' + repoName`; trusted worker queries GitHub Release API to authoritatively confirm that `selectedAsset.assetId` and `downloadUrl` are genuine release assets.

### ADR-21: Global Fan-Out Generation Fencing, Pure Transaction Callbacks & Atomic Batch Completion
- **Status:** Accepted (Phase 0.1.11 Reconciled)
- **Decision:** Mini-chunk fan-out transactions read `/system_config/deployment_state` inside the transaction boundary. If `genSeq < latestPublishedSequence`, the fan-out aborts as stale (`STALE_GLOBAL_GENERATION_ABORT`), strictly preventing older generations from modifying records not yet reached by newer publications. Submissions verify `approvedCatalogRevision <= capturedRevision` (moderation revision fence) and `/products/{productId}` status (delisted/flagged products never reactivated). Equal-sequence conflicting generation IDs fail closed (`HALT_CONFLICT`). Transaction callbacks are strictly pure (zero outer counter mutations), and child batch completion atomically updates parent summary counters in a single transaction. Exhausted retries (5 attempts) transition both child batch and parent generation to `manual_review` and alert administrators via `/admin_logs`.

### ADR-22: Deterministic Fan-Out Batch Preparation, Work Plan Verification & Bounded Cursor Pagination
- **Status:** Accepted (Phase 0.1.11 Reconciled)
- **Decision:** Fan-out child batches are prepared deterministically via `prepareFanoutBatches` (deduplicating, validating, sorting lexicographically, and partitioning into max 400-ID documents). The parent generation stores `fanoutPreparationStatus: 'prepared'`, `totalFanoutBatches`, and `expectedSubmissionCount` only after reading back and verifying every child batch document. Tier 1 publication is strictly conditioned on `fanoutPreparationStatus === 'prepared'`. Subcollection queries execute bounded cursor pagination (`limit(10)`, `orderBy('batchIndex', 'asc')`, `startAfter`), and worker ownership is guaranteed by GitHub Actions concurrency group `github-pages` combined with 15-minute CAS leases on batch documents. Conservative document sizing ($400 \times 128\text{ B} \approx 55\text{ KB} \ll 1\text{ MiB}$) eliminates unbound claims while honoring Firestore quotas.

### ADR-23: Work-Plan Digest Integrity, Stale Batch Quarantine & Transactional Distributed Lease Protocol
- **Status:** Accepted (Phase 0.1.12 Reconciled)
- **Decision:** Fan-out preparation validates every input submission ID, failing closed as `INVALID_SUBMISSION_ID_ABORT` without silent dropping. Deduplicated, lexicographically sorted IDs generate a canonical `workPlanDigest = sha256("workplan:v1:" + genId + ":" + sortedUniqueIds.join(','))`. Once marked `prepared`, the work plan is strictly immutable (`WORKPLAN_MUTATION_CONFLICT`). Stale batches from aborted prior attempts are cleaned up. Every persisted child batch is deeply verified element-by-element against its `batchDigest` before parent publication. Worker batch execution utilizes an atomic transaction lease protocol (`acquireBatchLease`) with unique `workerExecutionId` and 15-minute lease duration, asserted before mini-chunk processing and during atomic batch completion (`LEASE_LOST_ABORT`).

### ADR-24: Fail-Closed Product Validation & Moderation Revision Verification in Fan-Out Pipeline
- **Status:** Accepted (Phase 0.1.12 Reconciled)
- **Decision:** Submissions processed during fan-out must satisfy fail-closed entity checks:
  1. *Product Existence & Status:* Missing `/products/{targetProductId}` document fails closed (`skipped_product_not_found`) and never results in publication. Target products marked `delisted` or `flagged` fail closed and are never published or reactivated. Product ID mismatch fails closed. Only products with status `active` are eligible for publication.
  2. *Approval Revision Integer Integrity:* `approvedCatalogRevision` must be a valid positive integer (`Number.isInteger(rev) && rev > 0`). Missing, null, malformed, or non-positive values fail closed (`skipped_invalid_approval_revision`).
  3. *Captured Revision Boundary:* Submissions with `approvedCatalogRevision > capturedRevision` fail closed (`skipped_post_capture_reapproval`), ensuring post-capture approvals are deferred to subsequent generations.
  4. *Atomic Manual-Review Transition:* Batches exceeding 5 attempts or hitting fatal conflicts atomically transition both child batch (`manual_review`, lease cleared) and parent generation (`manual_review`) in a single transaction, and startup reconciler excludes them from automatic retry loops.

### ADR-25: Concurrency-Safe Work-Plan Preparation Lock, Active Batch Content Protection & Bounded Cleanup
- **Status:** Accepted (Phase 0.1.13 Hardened)
- **Decision:** Work-plan preparation in `prepareFanoutBatches` never relies on stale generation snapshots. Workers acquire an atomic 15-minute preparation ownership lock (`acquirePreparationLock`) on `/system_deployments/{generationId}` (`fanoutPreparationStatus: 'preparing'`, `preparationOwner`, `preparationExpiresAt`). Concurrent workers cannot prepare different work plans simultaneously. Expired locks are safely reclaimable. Input IDs are strictly validated (`INVALID_SUBMISSION_ID_ABORT`), deduplicated, sorted, and bound to a mandatory canonical 64-character hex `workPlanDigest`. Even on idempotent retries where a generation is marked `prepared`, persisted child batches are deeply verified. Active batch contents are strictly protected: existing active leases cannot be modified; conflicting work plans fail closed as `ACTIVE_BATCH_MUTATION_CONFLICT`. Completed batches remain strictly immutable (`COMPLETED_BATCH_CORRUPT_CONFLICT`). Stale batch cleanup and readback verification are bounded via cursor pagination (`limit(50)`), never deleting completed or active batches.

### ADR-26: Transactional Heartbeat Lease Renewal, Atomic Manual-Review Audit Ledger & Immutable Reconciler Cursor Pagination
- **Status:** Accepted (Phase 0.1.13 Hardened)
- **Decision:** Batch worker processing adopts Option A transactional heartbeat lease renewal (`renewBatchLease`). When remaining lease duration is under 5 minutes, workers transactionally assert lease ownership (`leaseOwner === workerExecutionId`), verify expiry, enforce a 60-minute maximum allowable window ceiling from `leaseAcquiredAt` (`MAX_LEASE_WINDOW_EXCEEDED`), and extend `leaseExpiresAt` by 15 minutes. Lost leases or timeouts trigger immediate worker shutdown (`LEASE_RENEWAL_LOST_ABORT`). Manual-review transitions execute as a single atomic Firestore transaction (`db.runTransaction`) updating child batch (`status: 'manual_review'`), parent generation (`submissionFanoutStatus: 'manual_review'`), and writing an immutable audit record to `/admin_logs` with deterministic document ID `fanout_mr_{genId}_{batchId}_attempt_{attempts}` under strict read-before-write semantics. The reconciler replaces mutable status ordering with cursor pagination ordered strictly by immutable `generationSequence` ASC (`limit(10)`, `startAfter(lastGenDoc)`), ensuring status transitions during traversal do not shift cursor positioning, and recovering uncompleted work across scheduled multi-run GitHub Actions sweeps without false "exactly-once" claims.

### ADR-27: Monotonic Fencing Tokens (`preparationEpoch` / `leaseEpoch`), Atomic Preparation Completion & Transaction-Fenced Stale Cleanup
- **Status:** Accepted (Phase 0.1.14 Hardened)
- **Decision:** Preparation and batch ownership replace timestamp/ID-only checks with strictly monotonic Firestore-persisted integer fencing tokens (`preparationEpoch` on `SystemDeploymentDocument`, `leaseEpoch` on `FanoutBatchDocument`) incremented atomically on every lock claim. Every critical mutation—bounded stale cleanup (`CLEANUP_PAGE_SIZE = 50` via `deleteStaleBatchIfPermitted`), fenced batch upserts (`upsertPreparedBatchFenced`), and final preparation commit (`finalizePreparationLock`)—executes inside a Firestore transaction asserting active owner ID, exact epoch match, intended digest match, and unexpired server lease. Expiration alone never allows an old worker to mutate batches, delete newer preparation batches, or commit `prepared`. Concurrent `pending` -> `processing` races during cleanup abort deletion atomically inside the transaction.

### ADR-28: Transactional Generation Finalization Boundary & Fenced Error/Manual-Review Isolation
- **Status:** Accepted (Phase 0.1.14 Hardened)
- **Decision:** Generation completion moves from un-transactional query-then-update to a single atomic `finalizeGenerationIfComplete` transaction verifying parent eligibility, Global Deployment Fence, zero `pending`/`processing`/`manual_review` batches, zero out-of-bounds batches, exact `completed` `.count()` aggregate matching `totalFanoutBatches` (catching missing batches), and exact parent scalar counter consistency. All `executeSubmissionFanout` entry/completion/retry/error paths execute transactionally with `(workerExecutionId, leaseEpoch)` and parent/global fencing: superseded workers exit with zero Firestore mutations, protecting newer leases, completed batches, parent state, and deterministic `/admin_logs` audit history while gracefully logging missing parent/child anomalies.
