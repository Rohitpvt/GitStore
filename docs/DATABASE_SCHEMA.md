# GitStore — Cloud Firestore Database Schema & Data Architecture

**Document Version:** 1.14.0  
**Phase:** Phase 0.1.14 — Preparation Fencing, Cleanup Safety & Finalization Integrity  
**Status:** IN_REVIEW — Awaiting Explicit User Approval  
**Data Schema Version:** 1.14.0  
**Database:** Google Cloud Firestore (Native Mode)

---

## 1. Overview & Data Modeling Principles

GitStore employs **Cloud Firestore** as its operational and transactional data backbone. The data model is optimized for document immutability, auditability, fine-grained client security rules, and minimal index overhead.

### Key Data Invariants
1. **Firebase Auth UID as Primary Application Identity & Strict Data Privacy:** All user-centric documents in `users` use the Firebase Auth UID as their document ID (`/users/{uid}`). User records are strictly private (`allow read: if isOwner(uid)`). Public developer profiles are isolated into an explicit public projection (`/public_profiles/{uid}`) with client-restricted, worker-managed reputation badges.
2. **Globally Unique Deterministic Entity IDs:** A single GitHub repository can distribute multiple independent software products. Repositories and products are identified by GitHub's immutable numeric repository ID:
   - Repository: `/repositories/gh_repo_{repoId}` (e.g. `gh_repo_892341901`)
   - Product: `/products/prod_{repoId}_{productSlug}` (e.g. `prod_892341901_viewer`)
   This mathematically prevents collisions even if two repositories under the same owner use the identical slug `viewer`.
3. **No Fake / Placeholder Firebase Accounts:** GitHub Issue submissions do **not** create placeholder Firebase Auth accounts. Unclaimed submissions record `submitterGithubId` (immutable numeric GitHub ID) and `claimStatus: 'unclaimed'`. They are claimed securely via an asynchronous `/claim_requests` queue when the developer authenticates via Firebase.
4. **Step-Up Proof Integrity, ActionHash Checksum & Nonce Replay Protection:** Administrative commands write to `/moderation_requests`. Moderation requests strictly require fresh GitHub step-up reauthentication (`reauthenticateWithPopup`). **Zero raw OAuth access tokens are stored in Firestore.** The request stores an action-bound payload containing caller UID (`requestedByUid`), immutable numeric GitHub ID (`identities['github.com'][0]`), `auth_time`, action, target document path, action nonce, action-specific payload, and a client-generated `actionHash` (which serves as a client data-integrity checksum, not a cryptographic signature). To prevent nonce reuse across different request documents, worker processing atomically claims the request and reserves the nonce in a dedicated collection `/consumed_stepup_nonces/{nonceHash}` within a single Firestore transaction. The Security Rules enforce a strict 5-minute authentication freshness gate at creation time (`auth_time < 300s`), while worker execution operates on a 30-minute queue TTL from `createdAt`. The worker validates the target document path against an explicit action-to-collection mapping and validates action-specific payload schemas.
5. **Node 24 GitHub Actions Pipeline & Provenance-Preserving Staging:** Batch operations run on official GitHub Actions pinned to Node 24 releases (`actions/checkout@v7.0.1`, `actions/setup-node@v7.1.0`, `actions/upload-pages-artifact@v5.0.0`, `actions/deploy-pages@v5.0.1`). Artifact staging follows a single authoritative procedure: the `site/` staging directory is constructed exclusively from the verified source commit, its digest is recomputed and verified (`stagedDigest === catalogDigest`), and no subsequent workflow step copies from `main`. Step outputs are exported via direct append writes to `$GITHUB_OUTPUT`.
6. **12-State Deployment Recovery State Machine & Dedicated Pages Status (`succeed`):** Deployments transition across a formal 12-state state machine. Catalog integrity is proven via a deterministic SHA-256 `catalogDigest` computed recursively over canonicalized catalog files (length-prefixed, null-byte framed `sha256:v1:...`, excluding manifest). GitHub Pages deployment status is verified using the dedicated official endpoint `GET /repos/{owner}/{repo}/pages/deployments/{pages_deployment_id}` (where parameter accepts numeric deployment ID or commit SHA reference) checking for the documented success status `"status": "succeed"` (distinct from generic deployments and builds). In Case B recovery, the reconciler restores the Git tree, validates the digest, reconstructs `site/`, and explicitly exports `deployNeeded = true` to trigger artifact packaging and Pages deployment. Fallback commit recovery follows the full GitHub Commits API pagination loop without arbitrary page caps, distinguishes rate-limit or network errors (`INCOMPLETE_SEARCH`) from true missing commits (`EMPTY_SEARCH`), and validates commit SHA formats before shell execution.
7. **Global Generation Fencing, Monotonic Token Preparation Fencing, Safe Cleanup, Lease Renewal & Atomic Finalization:** When finalizing deployment state, the worker executes a strict 2-tier process governed by immutable fencing tokens (`preparationEpoch`, `leaseEpoch`) and global generation fences:
   - **Tier 1 Publication Transaction:** Reads current versions of `/system_config/catalog_state`, `/system_config/deployment_state`, and `/system_deployments/{generationId}` BEFORE any writes. Inside the transaction, it verifies that child batch preparation is fully complete (`fanoutPreparationStatus === 'prepared'`), asserts no lingering lock (`!preparationOwner && !preparationExpiresAt`), enforces presence of a valid canonical 64-character hex `workPlanDigest` (failing closed as `PREPARED_DIGEST_MISSING_OR_INVALID_ABORT` if missing or malformed), evaluates generation ordering (`evaluateGenerationOrdering`), and enforces catalog revision monotonicity. Stale generations abort immediately (`stale_aborted`) with zero state modifications.
   - **Tier 2 Submission Fan-Out Execution:** Fan-out work is partitioned into bounded child documents (`/system_deployments/{generationId}/fanout_batches/{batchId}`) capped at 400 IDs each (~55 KB << 1 MiB limit).
     - *Epoch-Fenced Work-Plan Preparation (`prepareFanoutBatches`):* Never relies on stale `genData` passed into the function; always executes atomic transactions anchored by a strictly monotonic integer fencing counter `preparationEpoch` (incremented `+1` on every claim in `acquirePreparationLock`) combined with `preparationOwner`, `preparationDigest`, `preparationTotalBatches`, `preparationExpectedCount`, and a 15-minute `preparationExpiresAt`. Every mutation step—stale cleanup, batch persistence, and final preparation completion (`finalizePreparationLock`)—re-reads `genDocRef` inside `db.runTransaction` and asserts `preparationOwner === workerExecutionId`, `preparationEpoch === acquiredEpoch`, `fanoutPreparationStatus === 'preparing'`, `preparationDigest === workPlanDigest`, valid work-plan metadata, and unexpired lock (`preparationExpiresAt > now`). Expiration alone never lets an old worker finalize or mutate state once another worker increments `preparationEpoch`.
     - *Transaction-Fenced Stale Batch Cleanup (`deleteStaleBatchIfPermitted`):* Scans batches using bounded cursor pagination (`CLEANUP_PAGE_SIZE = 50`, `orderBy('batchIndex', 'asc')`, `startAfter(lastCleanupDoc)`). Each candidate stale deletion runs inside a Firestore transaction reading BOTH `genDocRef` and `batchRef`: asserting active preparation ownership (`preparationOwner`, `preparationEpoch`), rejecting batches stamped by newer preparations (`batch.preparationEpoch > acquiredEpoch`), and strictly preserving `completed`, `manual_review`, or actively leased (`processing` with unexpired lease) batches—even if a batch transitions from `pending` to `processing` between the paginated query read and the deletion transaction.
     - *Active Batch Content Protection & Immutability:* Inside fenced batch upsert transactions (`upsertPreparedBatchFenced`), active leased batches are read and asserted; differing content fails closed as `ACTIVE_BATCH_MUTATION_CONFLICT`. Completed batches remain strictly immutable (`COMPLETED_BATCH_CORRUPT_CONFLICT`).
     - *Fenced Fan-Out Execution, `leaseEpoch` & Option A Lease Renewal:* Initial fan-out entry validates `status === 'published'`, `fanoutPreparationStatus === 'prepared'`, eligible `submissionFanoutStatus`, and Global Deployment Fence inside `acquireGenerationFanoutSlot` transaction before incrementing `fanoutAttempts`. Each batch lease claims a monotonic `leaseEpoch` (`+1` on acquisition) alongside `workerExecutionId`. `renewBatchLease`, every submission mini-chunk transaction, and atomic batch completion all re-read `batchRef`, `genDocRef`, and `deployStateRef`, asserting `leaseOwner === workerExecutionId`, `leaseEpoch === activeLeaseEpoch`, unexpired lease, valid parent state, and Global Deployment Fence. Any superseded worker immediately aborts (`LEASE_LOST_ABORT`, `LEASE_RENEWAL_LOST_ABORT`, `STALE_GLOBAL_GENERATION_ABORT`) with zero Firestore writes.
     - *Fail-Closed Product & Revision Validation:* Missing, delisted, flagged, or inactive products and mismatched IDs fail closed. Submissions require positive integer `approvedCatalogRevision <= capturedRevision`.
     - *Concurrency-Safe Atomic Generation Finalization (`finalizeGenerationIfComplete`):* Replaces un-transactional query-then-update finalization with one atomic `db.runTransaction` reading `genDocRef`, `deployStateRef`, non-completed batch check (`status in ['pending', 'processing', 'manual_review']`), out-of-bounds batch check (`batchIndex >= totalFanoutBatches`), and `completed` batch `count()` aggregate. Refuses finalization if any `manual_review` batch exists, if any batch is missing (`completedCount !== totalFanoutBatches`), if parent scalar counters mismatch (`completedFanoutBatches !== totalFanoutBatches` or `completedSubmissionCount !== expectedSubmissionCount`), or if parent/global state shifted. Idempotent when already `finalized`.
     - *Fenced Atomic Manual-Review Recovery & Audit Logging:* Superseded/fencing errors perform zero database writes and never clear another worker's lease or mis-transition state. Legitimate fatal/5-retry failures run ONE atomic transaction reading `genDocRef`, `activeBatchRef`, `deployStateRef`, and deterministic `/admin_logs/fanout_mr_{genId}_{batchId}_attempt_{attempts}`: validating lease/generation ownership before transition, protecting completed batches, handling missing parent/child documents gracefully with anomaly audit metadata, and guaranteeing exact idempotency across retries.
     - *Stable Immutable Reconciler Pagination:* Discovers incomplete published generations via cursor pagination ordered strictly by immutable `generationSequence` ASC (`limit(10)`, `startAfter(lastGenDoc)`), ensuring status transitions do not shift cursor ordering and scheduled sweeps converge cleanly without claiming false "exactly-once" processing.
8. **Decoupled Storefront Access:** Storefront reads bypass Firestore completely during normal user browsing, consuming static JSON compiled by GitHub Actions and served by GitHub Pages.

---

## 2. Collection Specifications

### 2.1 Collection: `users` (Strictly Private)
- **Path:** `/users/{uid}`
- **Document ID:** Firebase Auth UID (string).
- **Description:** Sensitive profile and authorization metadata for developers and platform administrators. Strictly private to the authenticated owner and batch worker.
- **Access Rule:** Read: Authenticated owner (`request.auth.uid == uid`) and worker via Admin SDK only. Zero public read access. Client write is restricted to safe profile fields via strict creation allowlists and update-field diffing (`diff().affectedKeys().hasOnly(['displayName', 'avatarUrl', 'bio', 'settings', 'updatedAt'])`); client modification of privileged fields (`isAdmin`, `isVerifiedDeveloper`, `reputationScore`, `githubNumericId`, `email`) is blocked.

```typescript
interface UserDocument {
  uid: string;                       // Primary Key (matches Auth UID)
  email: string;                     // Verified contact email (Private PII)
  displayName: string;               // Display handle or GitHub full name
  avatarUrl: string;                 // URL to avatar
  bio?: string;                      // Developer biography
  githubUsername?: string | null;    // Informational handle (e.g. "octocat")
  githubNumericId?: string | null;   // Verified immutable GitHub numeric ID (worker-managed)
  isVerifiedDeveloper?: boolean;     // Admin-granted trust credential (worker-managed only)
  isAdmin?: boolean;                 // Informational flag (worker-managed only)
  reputationScore?: number;          // Calculated score (worker-managed only)
  settings?: {
    notificationEmail?: string;
    emailOnApproval?: boolean;
    emailOnRejection?: boolean;
  };
  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

### 2.2 Collection: `public_profiles` (Public Read Projection)
- **Path:** `/public_profiles/{uid}`
- **Document ID:** Firebase Auth UID (string).
- **Description:** Public developer profile projection safe for public consumption. Exposes public attribution without leaking emails, GitHub provider UIDs, or internal authorization flags.
- **Access Rule:** Public read (`allow read: if true;`). Authenticated owners may update `displayName`, `avatarUrl`, and `bio`. Fields `isVerifiedDeveloper` and `publishedProductIds` are written strictly by the worker via Admin SDK.

```typescript
interface PublicProfileDocument {
  userId: string;                    // Foreign Key -> users/{uid}
  displayName: string;               // Public display name
  githubUsername: string;            // GitHub handle for link attribution
  avatarUrl: string;                 // Public avatar URL
  bio: string;                       // Public developer bio
  isVerifiedDeveloper: boolean;      // Worker-managed trust badge (client write forbidden)
  publishedProductIds: string[];    // Worker-managed list of published product IDs (client write forbidden)
  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

### 2.3 Collection: `submissions` (Strict Client Creation Schema)
- **Path:** `/submissions/{submissionId}`
- **Document ID:** Globally unique ID: `sub_issue_{repoId}_{issueNumber}` (issue submissions) or `sub_dash_{nanoid}` (dashboard submissions).
- **Description:** Tracks every submitted application through its validation, review, and publication lifecycle.
- **Client Creation Schema vs. Worker-Managed Fields:**
  * **Client Creatable Fields ONLY:** `id`, `developerUid`, `submissionSource`, `repoNumericId`, `repoId`, `targetProductId`, `productData`, `status`, `claimStatus`, `createdAt`, `updatedAt`.
  * **Explicitly FORBIDDEN in Client Creation:** `validationResults`, `ownershipProof`, `processingLease`, `adminNotes`, `reviewedBy`, `reviewedAt`, `publishedProductId`. Any client attempt to inject these worker-managed fields violates `keys().hasOnly(...)` and is rejected by Firestore Security Rules.
  * **Worker-Managed Initialization:** Trusted batch workers initialize and update `validationResults`, `ownershipProof`, `processingLease`, `adminNotes`, `reviewedBy`, `reviewedAt`, and `publishedProductId` using the Firebase Admin SDK, which naturally bypasses Security Rules.

```typescript
type SubmissionStatus = 
  | 'queued'               // Awaiting batch worker lease
  | 'processing'           // Actively leased and under validation by GitHub Actions
  | 'needs_review'         // Automated validation passed; awaiting manual admin approval
  | 'approved'             // Qualified for publication; queued for catalog compilation
  | 'catalog_generating'   // Leased by compilation batch
  | 'catalog_committed'    // JSON catalog & manifest committed to Git; awaiting deployment
  | 'deploying'            // GitHub Pages deployment workflow in progress
  | 'deployment_verified'  // Verified via public HTTP manifest and dedicated Pages API
  | 'published'            // Confirmed live on GitHub Pages storefront
  | 'deployment_failed'    // Pages deploy failed/timed out; queued for recompilation retry
  | 'rejected'             // Failed manual review or policy inspection
  | 'abandoned';           // Failed validation or unrecoverable error

type OwnershipProofTier = 
  | 'direct_personal_owner'  // Personal repo matching developer's verified GitHub ID (Auto-Publish eligible)
  | 'org_member'             // Member of repository organization (Requires admin approval)
  | 'committer'              // Commits in Git log but not owner (Requires admin approval)
  | 'community_nominator'    // Third party recommending open-source tool (Requires admin approval)
  | 'unverified';            // Check failed or private repository

interface SubmissionDocument {
  id: string;                        // "sub_issue_{repoId}_{issueNumber}" or "sub_dash_{nanoid}"
  developerUid: string | null;       // Owner Firebase UID (null if unclaimed issue)
  submissionSource: 'dashboard' | 'github_issue';
  repoNumericId: number;             // Immutable numeric GitHub Repo ID e.g. 892341901
  repoId: string;                    // "gh_repo_" + repoNumericId
  targetProductId: string;           // "prod_" + repoNumericId + "_" + productSlug
  claimStatus: 'claimed' | 'unclaimed';
  submitterGithubId?: string;        // Extracted from Issue author for async claiming

  // Developer-Submitted Payload (Enforced by strict whitelist)
  productData: {
    name: string;                    // 3–60 chars
    slug: string;                    // 3–30 chars (lowercase a-z, 0-9, hyphens)
    repoUrl: string;                 // Must match exact "https://github.com/" + repoOwner + "/" + repoName
    repoOwner: string;               // 1-39 chars (valid GitHub handle)
    repoName: string;                // 1-100 chars (valid GitHub repo name)
    releaseTag: string;              // 1-50 chars
    selectedAsset: {
      name: string;                  // 1-128 chars
      extension: string;             // 1-16 chars
      sizeBytes: number;             // Positive integer <= 524,288,000 (500 MiB)
      downloadUrl: string;           // GitHub Release browser download URL (Authoritatively verified against GitHub API)
      assetId: number;               // Numeric asset ID (Authoritatively verified against GitHub API)
    };
    shortDescription: string;        // 10-200 chars
    fullDescription: string;         // 20-10000 chars (Markdown)
    category: string;                // Strict category enum
    iconUrl: string;                 // Optional HTTPS URL <= 500 chars
    screenshots: string[];           // Max 6 HTTPS URLs (each <= 500 chars)
    supportedPlatforms: string[];    // Bounded list: 1-6 unique items subset of ['windows', 'macos', 'linux', 'android', 'ios', 'web']
    version: string;                 // Bounded string in Rules (1-32 chars); Authoritatively validated as SemVer 2.0.0 by worker
    license: string;                 // Bounded string in Rules (1-50 chars); Authoritatively validated against official SPDX catalog by worker
    liveDemoUrl?: string | null;     // Optional HTTPS URL <= 500 chars
  };

  // State Management & Processing Lease (Worker-Managed via Admin SDK)
  status: SubmissionStatus;
  statusReason?: string | null;
  processingLease?: {
    leaseHolder: string | null;
    leaseAcquiredAt: FirebaseFirestore.Timestamp | null;
    leaseExpiresAt: FirebaseFirestore.Timestamp | null;
  } | null;

  // Automated GitHub Verification Results (Worker-Managed via Admin SDK)
  validationResults?: {
    repoExists: boolean;
    repoPublic: boolean;
    repoNotArchived: boolean;
    releaseExists: boolean;
    releaseNotDraft: boolean;
    assetExists: boolean;
    assetSizeMatch: boolean;
    validatedAt: FirebaseFirestore.Timestamp;
  } | null;

  // Repository Ownership Proof (Worker-Managed via Admin SDK)
  ownershipProof?: {
    tier: OwnershipProofTier;
    evidence: string;
    sufficientForAutoPublish: boolean;
    verifiedAt: FirebaseFirestore.Timestamp;
  } | null;

  adminNotes?: string | null;        // Worker-Managed via Admin SDK
  reviewedBy?: string | null;        // Worker-Managed via Admin SDK
  reviewedAt?: FirebaseFirestore.Timestamp | null; // Worker-Managed via Admin SDK
  approvedCatalogRevision?: number | null; // Monotonic catalog revision at which submission was approved (Worker-Managed via Admin SDK; used by Moderation Revision Fence)
  publishedProductId?: string | null; // Worker-Managed via Admin SDK
  publishedGenerationId?: string | null; // Worker-Managed via Admin SDK
  publishedGenerationSequence?: number | null; // Monotonic sequence of generation that published this submission (Worker-Managed via Admin SDK)

  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

### 2.4 Collection: `claim_requests`
- **Path:** `/claim_requests/{requestId}`
- **Document ID:** Auto-generated ID (`claim_req_{nanoid}`).
- **Description:** Secure queue for claiming unclaimed GitHub Issue Form submissions without giving browser clients write access to submission ownership fields.
- **Client Creation Whitelist:** Clients can ONLY supply `requestId`, `requesterUid`, `targetSubmissionId`, `status`, and `createdAt`.
- **Strictly Blocked Privileged Fields:** `developerUid`, `verifiedGithubId`, `claimStatus`, `isAdmin`, `processedAt`, `reviewedAt`, `reviewedBy`, `resolution`, `rejectionReason`, `workerLease`, and `workerId` are rejected by Security Rules if present in client create requests.

```typescript
interface ClaimRequestDocument {
  id: string;                        // "claim_req_{nanoid}"
  requesterUid: string;              // Must equal request.auth.uid (enforced by Security Rules)
  targetSubmissionId: string;        // Foreign key to submissions/{id}
  status: 'pending' | 'processing' | 'completed' | 'rejected_mismatch' | 'rejected_already_claimed';
  rejectionReason: string | null;    // Worker-managed
  verifiedGithubId: string | null;   // Extracted by worker from Firebase Admin SDK
  processedByWorkerRunId: string | null; // Worker-managed
  createdAt: FirebaseFirestore.Timestamp;
  processedAt: FirebaseFirestore.Timestamp | null; // Worker-managed
}
```

### 2.5 Collection: `moderation_requests` (Action-Bound Proof, Action-Specific Payloads)
- **Path:** `/moderation_requests/{requestId}`
- **Document ID:** Auto-generated ID (`mod_req_{nanoid}`).
- **Description:** Decoupled asynchronous command queue enabling administrators to initiate privileged actions with mandatory fresh GitHub step-up reauthentication.
- **Field Consistency:** The initiating admin UID is stored canonically in `requestedByUid` (matching `request.auth.uid`).
- **ActionHash Classification:** The client-supplied SHA-256 `actionHash` is a **data-integrity checksum** computed over `${action}:${targetDocumentPath}:${actionNonce}:${authTime}`. It detects client-side data tampering in transit, but does **not** serve as a cryptographic signature.
- **Authoritative Security Foundation:**
  1. Authenticated Firebase ID token with fresh `auth_time` (< 300s) and provider `github.com`.
  2. Verified numeric GitHub ID matching (`identities['github.com'][0]`).
  3. Authoritative collaborator permission verification against `Rohitpvt/GitStore` via GitHub REST API (`role_name === 'admin' || role_name === 'maintain'`).
  4. Worker-managed atomic nonce reservation in `/consumed_stepup_nonces`.
  5. Strict worker and security rule validation that `targetDocumentPath` matches the canonical action-to-target mapping and `payload` satisfies action-specific schemas.

#### Action-Specific Payload & Target Binding Matrix

| Action | Target Pattern (`targetDocumentPath`) | Target ID Format (`targetId`) | Permitted Payload Keys | Required Payload Keys | Field Types & Constraints |
|---|---|---|---|---|---|
| `APPROVE_SUBMISSION` | `submissions/${targetId}` | `^[a-zA-Z0-9_-]+$` | `reviewNotes` | None | `reviewNotes`: optional string, <= 1000 chars |
| `REJECT_SUBMISSION` | `submissions/${targetId}` | `^[a-zA-Z0-9_-]+$` | `rejectionReason`, `reviewNotes` | `rejectionReason` | `rejectionReason`: string, 10–1000 chars; `reviewNotes`: optional string, <= 1000 chars |
| `VERIFY_DEVELOPER` | `public_profiles/${targetId}` or `users/${targetId}` | `^[a-zA-Z0-9_-]+$` | `verificationReason`, `evidenceUrl` | `verificationReason` | `verificationReason`: string, 10–500 chars; `evidenceUrl`: optional string, <= 200 chars |
| `REVOKE_DEVELOPER` | `public_profiles/${targetId}` or `users/${targetId}` | `^[a-zA-Z0-9_-]+$` | `revocationReason` | `revocationReason` | `revocationReason`: string, 10–500 chars |
| `DELIST_PRODUCT` | `products/${targetId}` | `^prod_[0-9]+_[a-z0-9-]+$` | `delistReason`, `noticePeriodDays` | `delistReason` | `delistReason`: string, 10–1000 chars; `noticePeriodDays`: optional number, 0–30 |
| `FEATURE_PRODUCT` | `products/${targetId}` | `^prod_[0-9]+_[a-z0-9-]+$` | `featuredRank`, `featureNotes` | `featuredRank` | `featuredRank`: number, 1–100; `featureNotes`: optional string, <= 500 chars |

```typescript
type ModerationAction = 
  | 'APPROVE_SUBMISSION'
  | 'REJECT_SUBMISSION'
  | 'VERIFY_DEVELOPER'
  | 'REVOKE_DEVELOPER'
  | 'DELIST_PRODUCT'
  | 'FEATURE_PRODUCT';

interface StepUpProof {
  providerId: 'github.com';          // Enforced by Security Rules
  authTime: number;                  // Seconds since epoch, strictly matching request.auth.token.auth_time
  actionNonce: string;               // UUIDv4 or 64-char random hex generated on client
  targetDocumentPath: string;        // e.g. "submissions/sub_issue_892341901_42"
  actionHash: string;                // Client checksum: SHA256(`${action}:${targetDocumentPath}:${actionNonce}:${authTime}`)
}

interface ModerationRequestDocument {
  id: string;
  action: ModerationAction;
  targetId: string;                  // Entity identifier e.g. "sub_issue_892341901_42"
  targetDocumentPath: string;        // Full path e.g. "submissions/sub_issue_892341901_42"
  payload: Record<string, any>;      // Action-specific validated schema
  requestedByUid: string;            // Firebase Auth UID (must match request.auth.uid)
  githubUserId: string;              // Immutable numeric GitHub user ID (must match token identities)
  stepUpProof: StepUpProof;
  status: 'pending' | 'processing' | 'completed' | 'rejected' | 'expired';
  rejectionReason: string | null;    // Worker-managed
  processedByWorkerRunId: string | null;
  createdAt: FirebaseFirestore.Timestamp;
  processedAt: FirebaseFirestore.Timestamp | null;
}
```

### 2.6 Collection: `consumed_stepup_nonces` (Worker-Managed Replay Ledger)
- **Path:** `/consumed_stepup_nonces/{nonceHash}`
- **Document ID:** `nonceHash` (SHA-256 hex string of `stepUpProof.actionNonce`).
- **Description:** Internal ledger preventing step-up nonce reuse across different moderation request documents.
- **Client Access:** `allow read, write: if false;` (Internal collection; Admin SDK only).
- **Atomic Reservation Invariant:** In the exact same Firestore transaction that leases a moderation request and transitions it to `processing`, the worker checks whether `/consumed_stepup_nonces/{nonceHash}` exists. If it exists, the transaction fails and the request is rejected with `NONCE_ALREADY_CONSUMED`. If it does not exist, the worker creates the document.

```typescript
interface ConsumedStepUpNonceDocument {
  nonceHash: string;                 // Primary key: SHA256(actionNonce)
  requestId: string;                 // Reference to moderation_requests/{id}
  requestedByUid: string;            // Administrator UID (matches request.requestedByUid)
  action: ModerationAction;          // Moderation action authorized
  targetDocumentPath: string;        // Document modified
  workerRunId: string;               // Actions run ID consuming the nonce
  consumedAt: FirebaseFirestore.Timestamp;
}
```

### 2.7 Collection: `products`
- **Path:** `/products/{productId}`
- **Document ID:** Deterministic Globally Unique Key: `prod_{repoNumericId}_{productSlug}` (e.g. `prod_892341901_viewer`).
- **Description:** Authoritative live catalog of active software products. Supports multiple products per repository without cross-repository collisions.

```typescript
interface ProductDocument {
  id: string;                        // "prod_" + repoNumericId + "_" + productSlug
  slug: string;                      // Unique slug within the repository (e.g., "viewer")
  name: string;                      // Application name
  repoNumericId: number;             // GitHub immutable repo ID e.g. 892341901
  repoId: string;                    // "gh_repo_" + repoNumericId
  developerUid: string | null;       // Owner UID (null if unclaimed)
  developerSnapshot: {
    displayName: string;
    avatarUrl: string;
    githubUsername: string;
    isVerifiedDeveloper: boolean;    // Trust badge
  };

  // Upstream Repository Metadata (Updated on repo rename/transfer)
  repoUrl: string;
  repoOwner: string;
  repoName: string;
  releaseTag: string;
  downloadAsset: {
    name: string;
    extension: string;
    sizeBytes: number;
    downloadUrl: string;
    assetId: number;
    releasePublishedAt: FirebaseFirestore.Timestamp;
  };

  shortDescription: string;
  fullDescription: string;
  category: string;
  iconUrl: string;
  screenshots: string[];
  supportedPlatforms: string[];
  version: string;
  license: string;
  liveDemoUrl: string | null;

  metrics: {
    githubStars: number;
    githubForks: number;
    releaseDownloads: number;
    gitStoreViews: number;
  };

  catalogGenerationId: string;       // Matched with deployed data/deployment-manifest.json
  catalogCommitSha: string;          // Git commit SHA that published this product
  catalogDigest: string;             // SHA-256 digest of catalog state (sha256:v1:...)
  status: 'active' | 'delisted' | 'flagged';
  featured: boolean;
  publishedAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

### 2.8 Collection: `system_deployments` (Internal Tracking)
- **Path:** `/system_deployments/{generationId}`
- **Document ID:** `generationId` (e.g., `gen_1730635200000_a1b2c3d4`).
- **Description:** Tracks compilation generations, commit provenance, staged digest validation, deployment verification, and independently recoverable submission fan-out.
- **Client Access:** `allow read, write: if false;` (Internal collection; Admin SDK only).

```typescript
interface SystemDeploymentDocument {
  generationId: string;              // Primary key
  generationSequence: number;        // Strictly monotonic generation counter
  capturedRevision: number;          // Mandatory catalog revision snapshot (never substituted with sequence)
  finalizedRevision?: number | null; // Revision confirmed at publication finalization
  catalogCommitSha: string | null;   // 40-char git commit SHA on origin/main
  catalogDigest: string;             // Expected canonical digest (sha256:v1:...)
  stagedDigest?: string | null;      // Digest recomputed from staged site/data files
  pagesDeploymentReference: string | number | null; // Numeric ID or commit SHA reference
  status: 'pending' | 'catalog_committed' | 'deploying' | 'published' | 'finalized' | 'failed' | 'stale_aborted' | 'deployment_retained';
  reconciliationStatus: 'none' | 'sha_recovered' | 'pages_dispatched' | 'pending_retry' | 'fanout_pending' | 'reconciled' | 'manual_review' | 'abandoned';
  lastObservedPagesStatus: 'succeed' | 'queued' | 'in_progress' | 'errored' | null;

  // Bounded & Independently Recoverable Submission Fan-Out Summary State (O(1) Document Size)
  fanoutPreparationStatus: 'pending' | 'preparing' | 'prepared'; // Atomic preparation lock state
  preparationOwner: string | null;   // Unique worker execution identifier holding preparation lock (or null)
  preparationEpoch: number;          // Strictly monotonic preparation fencing token (+1 per lock claim; prevents ABA & stale writes)
  preparationExpiresAt: FirebaseFirestore.Timestamp | null; // Atomic 15-minute preparation lock expiry timestamp
  preparationDigest?: string | null; // Intended 64-char hex digest pinned while status === 'preparing' (validated at final commit)
  preparationTotalBatches?: number | null; // Intended total batch count pinned while status === 'preparing'
  preparationExpectedCount?: number | null; // Intended submission count pinned while status === 'preparing'
  workPlanDigest: string | null;     // Mandatory canonical 64-char hex sha256("workplan:v1:" + generationId + ":" + sortedUniqueIds.join(',')) committed only when 'prepared'
  submissionFanoutStatus: 'pending' | 'in_progress' | 'completed' | 'partial' | 'failed' | 'manual_review';
  expectedSubmissionCount: number;   // Total expected submissions across all batches (O(1) scalar)
  completedSubmissionCount: number;  // Confirmed successfully processed/skipped submissions (O(1) scalar)
  totalFanoutBatches: number;        // Total deterministic batch documents in subcollection (O(1) scalar)
  completedFanoutBatches: number;    // Number of completed batches in subcollection (O(1) scalar)
  fanoutAttempts: number;            // Number of fan-out execution attempts across the generation
  lastFanoutAttemptAt?: FirebaseFirestore.Timestamp | null;
  lastFanoutError?: string | null;
  manualReviewAt?: FirebaseFirestore.Timestamp | null; // Timestamp when manual review was triggered

  attemptCount: number;
  createdAt: FirebaseFirestore.Timestamp;
  publishedAt?: FirebaseFirestore.Timestamp | null;
  finalizedAt?: FirebaseFirestore.Timestamp | null;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

### 2.11 Subcollection: `fanout_batches` (Bounded Submission Fan-Out Storage)
- **Path:** `/system_deployments/{generationId}/fanout_batches/{batchId}`
- **Document ID:** Deterministic zero-padded batch ID (`batch_00000`, `batch_00001`, ..., `batch_NNNNN`).
- **Description:** Stores partitioned chunks of expected submission IDs (maximum 400 IDs per document, occupying ~55 KB at max 128 chars/ID, strictly ~5.3% of Firestore's 1 MiB limit). Replaces unbounded arrays on the parent generation document with bounded, quota-aware child documents.
- **Client Access:** `allow read, write: if false;` (Internal subcollection; Admin SDK only).

```typescript
interface FanoutBatchDocument {
  generationId: string;              // Parent generation ID
  batchIndex: number;                // 0-indexed sequential batch counter
  batchId: string;                   // Deterministic ID (e.g., "batch_00000")
  submissionIds: string[];           // Bounded array: max 400 /submissions/{id} document IDs (conservative size: 400 * 128 B = 51.2 KB + JSON overhead ~55 KB << 1 MiB limit)
  batchDigest: string;               // Canonical sha256("batch:v1:" + generationId + ":" + batchIndex + ":" + chunkIds.join(','))
  preparationEpoch: number;          // Preparation fencing epoch that wrote/validated this batch document
  status: 'pending' | 'processing' | 'completed' | 'manual_review';
  expectedCount: number;             // submissionIds.length (<= 400)
  completedCount: number;            // Confirmed updated or idempotently verified submissions
  skippedCount: number;              // Submissions skipped due to newer generation sequence, revision fence, or product delisting
  fanoutAttempts: number;            // Number of execution attempts for this specific batch
  leaseOwner: string | null;         // Unique worker execution identifier holding active processing lease (or null)
  leaseEpoch: number;                // Monotonic batch lease fencing token (+1 per acquisition; preserved after release for idempotency)
  leaseAcquiredAt?: FirebaseFirestore.Timestamp | null; // Timestamp when active lease was acquired
  leaseExpiresAt: FirebaseFirestore.Timestamp | null; // Atomic 15-minute lease expiry timestamp
  lastHeartbeatAt?: FirebaseFirestore.Timestamp | null; // Timestamp when lease heartbeat was last renewed
  lastAttemptAt?: FirebaseFirestore.Timestamp | null;
  lastError?: string | null;
  failedAt?: FirebaseFirestore.Timestamp | null;
  createdAt: FirebaseFirestore.Timestamp;
  completedAt?: FirebaseFirestore.Timestamp | null;
  updatedAt: FirebaseFirestore.Timestamp;
}
```

---

## 3. Provenance-Preserving Staging & Error-Classified Reconciler

### 3.1 Single Authoritative Staging Procedure
To prevent artifact corruption and ensure exact provenance:
1. Identify the exact target `catalogCommitSha`.
2. Completely remove any existing staging directory: `rm -rf site/`.
3. Construct `site/` exclusively from the target commit (using git archive or dedicated clean checkout).
4. Place static pages (`index.html`, `admin.html`, `dashboard.html`, `product.html`, `explore.html`, `submit.html`), `assets/`, and compiled `data/` into `site/`.
5. Recompute the catalog digest directly from the staged files: `stagedDigest = computeCatalogDigest('site/data')`.
6. Assert `stagedDigest === gen.catalogDigest`. If mismatch, delete `site/` and abort staging immediately.
7. Confirm `site/data/deployment-manifest.json` matches `{ generationId, generationSequence, catalogDigest }`.
8. Do not copy from `main` or workspace files after staging completes.
9. Preserve `site/` intact until `actions/upload-pages-artifact@v5.0.0` packages it.

### 3.2 Output Bridge Implementation (`scripts/processor/output-bridge.js`)
A Node.js function returning an object does not populate Actions step outputs. The output bridge writes directly to `$GITHUB_OUTPUT`:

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

### 3.3 Executable Reconciler Logic with Error Classification & 2-Tier Finalization

```javascript
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { emitStepOutput } from './output-bridge.js';

export function evaluateGenerationOrdering(artifactSeq, artifactGenId, activeSeq, activeGenId) {
  if (artifactSeq < activeSeq) return 'REJECT_STALE';
  if (artifactSeq === activeSeq && artifactGenId === activeGenId) return 'ALLOW_IDEMPOTENT';
  if (artifactSeq === activeSeq && artifactGenId !== activeGenId) return 'HALT_CONFLICT';
  return 'ALLOW_NEW';
}

/**
 * Strict error classifier for GitHub Commits & Contents API inspection during commit recovery.
 * Invariant: Only a confirmed HTTP 404 for missing manifest blob is treated as a benign skip.
 * All other failures are classified as incomplete, retryable, corrupt, or fatal.
 */
export function classifyCommitInspectionError(err) {
  // 1. Benign absence: Only a confirmed 404 indicating manifest blob does not exist in that commit
  if (err.status === 404) {
    return { classification: 'CANDIDATE_NO_MANIFEST', isFatal: false, isIncomplete: false, isCorrupt: false, retryable: false };
  }

  // 2. Fatal auth failure (bad or expired token)
  if (err.status === 401) {
    return { classification: 'API_AUTH_ERROR', isFatal: true, isIncomplete: true, isCorrupt: false, retryable: false };
  }

  // 3. Permission or secondary rate limit / abuse detection
  if (err.status === 403) {
    return { classification: 'API_PERMISSION_OR_RATE_LIMIT', isFatal: false, isIncomplete: true, isCorrupt: false, retryable: true };
  }

  // 4. Rate limit (primary API rate limit hit)
  if (err.status === 429) {
    return { classification: 'API_RATE_LIMIT', isFatal: false, isIncomplete: true, isCorrupt: false, retryable: true };
  }

  // 5. Upstream server error (5xx)
  if (err.status >= 500 && err.status < 600) {
    return { classification: 'API_SERVER_ERROR', isFatal: false, isIncomplete: true, isCorrupt: false, retryable: true };
  }

  // 6. Network timeouts, connection resets, DNS failures
  if (err.code === 'ETIMEDOUT' || err.code === 'ECONNRESET' || err.code === 'ENOTFOUND' || err.name === 'AbortError' || (err.message && /timeout|reset|network|fetch/i.test(err.message))) {
    return { classification: 'NETWORK_ERROR', isFatal: false, isIncomplete: true, isCorrupt: false, retryable: true };
  }

  // 7. Malformed JSON / SyntaxError during manifest blob parsing
  if (err instanceof SyntaxError || (err.message && /JSON/i.test(err.message))) {
    return { classification: 'CANDIDATE_CORRUPT_MANIFEST', isFatal: false, isIncomplete: false, isCorrupt: true, retryable: false };
  }

  // 8. Missing response content (malformed payload from Contents API)
  if (err.message && /content/i.test(err.message)) {
    return { classification: 'API_MALFORMED_RESPONSE', isFatal: false, isIncomplete: true, isCorrupt: true, retryable: true };
  }

  // 9. All other unexpected errors
  return { classification: 'UNEXPECTED_ERROR', isFatal: false, isIncomplete: true, isCorrupt: false, retryable: true };
}

/**
 * Reconciles live deployed GitHub Pages state, recovers unpersisted Git commit SHAs,
 * classifies commit inspection errors, and executes 2-tier finalization.
 */
async function reconcilePublishedState(db, octokit, pagesUrl) {
  let handoffResult = { deployNeeded: false };

  // 1. Fetch current global deployment and catalog state
  const stateDoc = await db.collection('system_config').doc('deployment_state').get();
  const state = stateDoc.exists ? stateDoc.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };

  const catalogStateDoc = await db.collection('system_config').doc('catalog_state').get();
  const catalogState = catalogStateDoc.exists ? catalogStateDoc.data() : { latestRequestedRevision: 0, latestPublishedRevision: 0 };

  // 2. Fetch public deployment manifest from live GitHub Pages CDN
  let liveManifest = null;
  try {
    const res = await fetch(`${pagesUrl}/data/deployment-manifest.json?t=${Date.now()}`, {
      headers: { 'Cache-Control': 'no-cache' }
    });
    if (res.ok) liveManifest = await res.json();
  } catch (err) {
    console.warn('[Reconciler] Could not reach public Pages manifest.', err.message);
  }

  // 3. Shared Generation Ordering Evaluation
  if (liveManifest) {
    const orderDecision = evaluateGenerationOrdering(
      liveManifest.generationSequence,
      liveManifest.generationId,
      state.latestPublishedSequence,
      state.latestPublishedGenerationId
    );

    if (orderDecision === 'REJECT_STALE') {
      console.warn(`[Reconciler] Case 1 (Stale): CDN manifest sequence (${liveManifest.generationSequence}) < latest published (${state.latestPublishedSequence}). Aborting.`);
      return handoffResult;
    } else if (orderDecision === 'ALLOW_IDEMPOTENT') {
      console.log(`[Reconciler] Case 2 (Idempotent): CDN matches currently published generation ${liveManifest.generationId}.`);
    } else if (orderDecision === 'HALT_CONFLICT') {
      console.error(`[Reconciler] CRITICAL SECURITY ALERT: Case 3 (Sequence Conflict). Manifest seq ${liveManifest.generationSequence} claimed by ${liveManifest.generationId}, but Firestore has ${state.latestPublishedGenerationId}. Halting.`);
      return handoffResult;
    }
  }

  // 4. Query active deployments pending finalization or retry across non-terminal reconciliation states
  const pendingGenerations = await db.collection('system_deployments')
    .where('status', 'in', ['pending', 'built', 'dispatched', 'deploying', 'catalog_committed', 'deployment_retained'])
    .where('reconciliationStatus', 'in', ['none', 'sha_recovered', 'pages_dispatched', 'pending_retry'])
    .get();

  for (const genDoc of pendingGenerations.docs) {
    const gen = genDoc.data();
    console.log(`[Reconciler] Evaluating generation ${gen.generationId} (seq ${gen.generationSequence}) for recovery...`);

    const orderDecision = evaluateGenerationOrdering(
      gen.generationSequence,
      gen.generationId,
      state.latestPublishedSequence,
      state.latestPublishedGenerationId
    );

    if (orderDecision === 'REJECT_STALE') {
      console.warn(`[Reconciler] Retiring superseded generation ${gen.generationId} (seq ${gen.generationSequence} < ${state.latestPublishedSequence}). Marking stale_aborted.`);
      await genDoc.ref.update({
        status: 'stale_aborted',
        reconciliationStatus: 'stale_aborted',
        updatedAt: new Date()
      });
      continue;
    }

    if (orderDecision === 'HALT_CONFLICT') {
      console.error(`[Reconciler] CRITICAL HALT: Sequence collision in pending generation ${gen.generationId} at sequence ${gen.generationSequence}. Routing to manual_review.`);
      await genDoc.ref.update({
        status: 'failed',
        reconciliationStatus: 'manual_review',
        updatedAt: new Date()
      });
      continue;
    }

    let isPagesSucceed = false;
    let isManifestVerified = false;

    if (gen.pagesDeploymentReference) {
      try {
        const pagesRes = await octokit.rest.repos.getPagesDeployment({
          owner: 'Rohitpvt',
          repo: 'GitStore',
          pages_deployment_id: gen.pagesDeploymentReference
        });
        if (pagesRes.data && pagesRes.data.status === 'succeed') {
          isPagesSucceed = true;
          await genDoc.ref.update({ lastObservedPagesStatus: 'succeed', updatedAt: new Date() });
        }
      } catch (pagesErr) {
        console.warn(`[Reconciler] Pages deployment inspection error for ${gen.generationId}: ${pagesErr.message}`);
      }
    }

    if (isPagesSucceed && liveManifest) {
      if (liveManifest.generationId === gen.generationId && liveManifest.catalogDigest === gen.catalogDigest) {
        isManifestVerified = true;
      }
    }

    // Two-Tier Transactional Finalization
    if (isPagesSucceed && isManifestVerified) {
      console.log(`[Reconciler] Healing generation ${gen.generationId}. Finalizing Firestore.`);

      try {
        // TIER 1: Atomic Global State Anchor Transaction (3 writes)
        await db.runTransaction(async (transaction) => {
          // READ 1: catalog_state
          const catalogStateRef = db.collection('system_config').doc('catalog_state');
          const liveCatDoc = await transaction.get(catalogStateRef);
          const liveCat = liveCatDoc.exists ? liveCatDoc.data() : { latestRequestedRevision: 0, latestPublishedRevision: 0 };

          // READ 2: deployment_state
          const deployStateRef = db.collection('system_config').doc('deployment_state');
          const liveDepDoc = await transaction.get(deployStateRef);
          const liveDep = liveDepDoc.exists ? liveDepDoc.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };

          // READ 3: generation record
          const genRef = db.collection('system_deployments').doc(gen.generationId);
          const genFreshDoc = await transaction.get(genRef);
          if (!genFreshDoc.exists) throw new Error('GENERATION_NOT_FOUND');
          const freshGen = genFreshDoc.data();

          if (typeof freshGen.capturedRevision !== 'number') {
            throw new Error(`INVALID_CAPTURED_REVISION: Not a number in ${gen.generationId}`);
          }

          // Complete shared ordering decision
          const orderDecision = evaluateGenerationOrdering(
            freshGen.generationSequence,
            freshGen.generationId,
            liveDep.latestPublishedSequence,
            liveDep.latestPublishedGenerationId
          );

          if (orderDecision === 'REJECT_STALE') {
            throw new Error(`STALE_GENERATION_ABORT: sequence ${freshGen.generationSequence} < latestPublishedSequence ${liveDep.latestPublishedSequence}`);
          }
          if (orderDecision === 'HALT_CONFLICT') {
            throw new Error(`HALT_CONFLICT: sequence collision at ${freshGen.generationSequence}`);
          }

          // Revision monotonicity check
          if (freshGen.capturedRevision < liveCat.latestPublishedRevision) {
            throw new Error(`STALE_REVISION_ABORT: capturedRevision ${freshGen.capturedRevision} < latestPublishedRevision ${liveCat.latestPublishedRevision}`);
          }
          if (freshGen.capturedRevision > liveCat.latestRequestedRevision) {
            throw new Error(`FUTURE_REVISION_ANOMALY: capturedRevision ${freshGen.capturedRevision} > latestRequestedRevision ${liveCat.latestRequestedRevision}`);
          }

          // Invariant: Fan-out work plan must be fully prepared, unlocked, and verified before Tier 1 publication commits!
          if (freshGen.fanoutPreparationStatus !== 'prepared' || freshGen.preparationOwner || freshGen.preparationExpiresAt) {
            throw new Error(`PREPARATION_INCOMPLETE_ABORT: Generation ${freshGen.generationId} fan-out batches must be prepared and unlocked before Tier 1 publication (status=${freshGen.fanoutPreparationStatus || 'pending'}, owner=${freshGen.preparationOwner}).`);
          }

          // Invariant: Prepared generation must have a valid canonical 64-char hex workPlanDigest
          if (!freshGen.workPlanDigest || typeof freshGen.workPlanDigest !== 'string' || !/^[0-9a-f]{64}$/.test(freshGen.workPlanDigest)) {
            throw new Error(`PREPARED_DIGEST_MISSING_OR_INVALID_ABORT: Generation ${freshGen.generationId} marked prepared but lacks a valid 64-character hex workPlanDigest.`);
          }

          const nextPublishedRev = Math.max(liveCat.latestPublishedRevision, freshGen.capturedRevision);
          const isDirty = liveCat.latestRequestedRevision > nextPublishedRev;

          // WRITE 1: Advance deployment_state
          transaction.set(deployStateRef, {
            latestPublishedSequence: freshGen.generationSequence,
            latestPublishedGenerationId: freshGen.generationId,
            latestPublishedCommitSha: freshGen.catalogCommitSha,
            latestPublishedCatalogDigest: freshGen.catalogDigest,
            status: 'idle',
            lastPublishedAt: new Date(),
            updatedAt: new Date()
          }, { merge: true });

          // WRITE 2: Advance catalog_state
          transaction.set(catalogStateRef, {
            latestPublishedRevision: nextPublishedRev,
            isDirty: isDirty,
            lastPublishedGenerationId: freshGen.generationId,
            lastPublishedAt: new Date(),
            updatedAt: new Date()
          }, { merge: true });

          // WRITE 3: Advance system_deployments record to published (with fan-out pending)
          transaction.update(genRef, {
            status: 'published',
            reconciliationStatus: 'fanout_pending',
            submissionFanoutStatus: 'pending',
            completedSubmissionCount: 0,
            completedFanoutBatches: 0,
            fanoutAttempts: 0,
            finalizedRevision: nextPublishedRev,
            verifiedAt: new Date(),
            updatedAt: new Date()
          });
        });

        // TIER 2: Execute Independently Recoverable Submission Status Fan-Out
        await executeSubmissionFanout(db, genDoc.ref, gen);

      } catch (err) {
        if (err.message && (err.message.includes('STALE_GENERATION_ABORT') || err.message.includes('STALE_REVISION_ABORT'))) {
          console.warn(`[Reconciler] Stale finalization aborted safely. Marking generation ${gen.generationId} as stale_aborted.`);
          await genDoc.ref.update({ status: 'stale_aborted', reconciliationStatus: 'stale_aborted', updatedAt: new Date() });
        } else if (err.message && err.message.includes('PREPARATION_INCOMPLETE_ABORT')) {
          console.warn(`[Reconciler] Fan-out preparation incomplete for generation ${gen.generationId}. Retaining generation in pending.`);
        } else if (err.message && err.message.includes('PREPARED_DIGEST_MISSING_OR_INVALID_ABORT')) {
          console.error(`[Reconciler] Prepared digest missing or invalid for generation ${gen.generationId}. Routing to manual_review.`);
          await genDoc.ref.update({ status: 'failed', reconciliationStatus: 'manual_review', updatedAt: new Date() });
        } else {
          throw err;
        }
      }
    }
  }

  // 5. Query published generations with incomplete submission fan-out via stable immutable cursor pagination
  // Cursor Ordering Invariant: Ordering is strictly on immutable 'generationSequence' ASC.
  // Because 'generationSequence' is immutable, status transitions ('pending' -> 'in_progress' -> 'completed')
  // during traversal do NOT shift document cursor positions or cause skipped records.
  const GEN_PAGE_SIZE = 10;
  let lastGenDoc = null;
  let hasMoreGenerations = true;

  while (hasMoreGenerations) {
    let genQuery = db.collection('system_deployments')
      .where('status', '==', 'published')
      .where('submissionFanoutStatus', 'in', ['pending', 'in_progress', 'partial'])
      .orderBy('generationSequence', 'asc')
      .limit(GEN_PAGE_SIZE);

    if (lastGenDoc) {
      genQuery = genQuery.startAfter(lastGenDoc);
    }

    const genPageSnap = await genQuery.get();

    if (genPageSnap.empty) {
      hasMoreGenerations = false;
      break;
    }

    for (const fanoutDoc of genPageSnap.docs) {
      const fanoutGen = fanoutDoc.data();
      console.log(`[Reconciler] Resuming incomplete submission fan-out for generation ${fanoutGen.generationId} (${fanoutGen.completedFanoutBatches || 0}/${fanoutGen.totalFanoutBatches || 0} batches completed).`);
      await executeSubmissionFanout(db, fanoutDoc.ref, fanoutGen);
    }

    if (genPageSnap.size < GEN_PAGE_SIZE) {
      hasMoreGenerations = false;
    } else {
      lastGenDoc = genPageSnap.docs[genPageSnap.docs.length - 1];
    }
  }

  return handoffResult;
}

/**
 * Helper: Atomically claims the preparation lock for a generation's work plan.
 * Prevents concurrent workers from preparing different work plans for the same generation.
 */
async function acquirePreparationLock(db, genDocRef, workerExecutionId, workPlanDigest, totalBatches, expectedCount) {
  return await db.runTransaction(async (tx) => {
    const snap = await tx.get(genDocRef);
    if (!snap.exists) {
      throw new Error(`GENERATION_NOT_FOUND: Generation document ${genDocRef.id} does not exist`);
    }
    const freshGen = snap.data();
    const now = Date.now();

    // Reject closed/terminal generations cleanly
    if (freshGen.status === 'stale_aborted' || freshGen.status === 'failed' || freshGen.status === 'finalized') {
      throw new Error(`GENERATION_TERMINAL_ABORT: Generation ${genDocRef.id} is in terminal/aborted status '${freshGen.status}'. Cannot prepare fan-out batches.`);
    }

    // 1. If already prepared, validate digest format and check for immutability conflicts
    if (freshGen.fanoutPreparationStatus === 'prepared') {
      if (!freshGen.workPlanDigest || typeof freshGen.workPlanDigest !== 'string' || !/^[0-9a-f]{64}$/.test(freshGen.workPlanDigest)) {
        throw new Error(`PREPARED_DIGEST_MISSING_OR_INVALID_ABORT: Generation ${genDocRef.id} marked prepared but lacks a valid 64-character hex workPlanDigest`);
      }
      if (freshGen.workPlanDigest !== workPlanDigest) {
        throw new Error(`WORKPLAN_MUTATION_CONFLICT: Generation ${genDocRef.id} is already marked 'prepared' with digest ${freshGen.workPlanDigest}, but received differing work-plan digest ${workPlanDigest}. Mutation forbidden.`);
      }
      return { acquired: false, status: 'already_prepared', preparationEpoch: freshGen.preparationEpoch || 0, genData: freshGen };
    }

    // 2. If currently being prepared by another worker, check lock expiration
    if (freshGen.fanoutPreparationStatus === 'preparing') {
      const lockExpiresAtMillis = freshGen.preparationExpiresAt ? freshGen.preparationExpiresAt.toMillis() : 0;
      if (lockExpiresAtMillis > now && freshGen.preparationOwner !== workerExecutionId) {
        return {
          acquired: false,
          status: 'locked',
          owner: freshGen.preparationOwner,
          expiresAt: freshGen.preparationExpiresAt
        };
      }
      // Lock expired or held by same worker execution: advance monotonic preparationEpoch on reclaim
    }

    // 3. Claim atomic 15-minute preparation ownership lock with monotonic fencing epoch
    const nextEpoch = (typeof freshGen.preparationEpoch === 'number' ? freshGen.preparationEpoch : 0) + 1;
    const lockExpiry = new Date(now + 15 * 60 * 1000);
    tx.update(genDocRef, {
      fanoutPreparationStatus: 'preparing',
      preparationOwner: workerExecutionId,
      preparationEpoch: nextEpoch,
      preparationDigest: workPlanDigest,
      preparationTotalBatches: totalBatches,
      preparationExpectedCount: expectedCount,
      preparationExpiresAt: lockExpiry,
      updatedAt: new Date(now)
    });

    return { acquired: true, status: 'acquired', preparationEpoch: nextEpoch, genData: freshGen };
  });
}

/**
 * Helper: Validates authoritative preparation ownership & fencing epoch inside an active Firestore transaction.
 */
function assertPreparationOwnershipInTx(freshGen, genId, workerExecutionId, expectedEpoch, expectedDigest) {
  const now = Date.now();
  if (freshGen.status === 'stale_aborted' || freshGen.status === 'failed' || freshGen.status === 'finalized') {
    throw new Error(`PREPARATION_FENCING_ABORT: Generation ${genId} entered '${freshGen.status}' during preparation`);
  }
  if (freshGen.fanoutPreparationStatus !== 'preparing') {
    throw new Error(`PREPARATION_FENCING_ABORT: Generation ${genId} preparation state is '${freshGen.fanoutPreparationStatus}', expected 'preparing'`);
  }
  if (freshGen.preparationOwner !== workerExecutionId) {
    throw new Error(`PREPARATION_FENCING_ABORT: Generation ${genId} preparation ownership lost to '${freshGen.preparationOwner}' (expected '${workerExecutionId}')`);
  }
  if (freshGen.preparationEpoch !== expectedEpoch) {
    throw new Error(`PREPARATION_FENCING_ABORT: Generation ${genId} preparation epoch mismatch (stored ${freshGen.preparationEpoch}, expected ${expectedEpoch})`);
  }
  if (freshGen.preparationDigest !== expectedDigest) {
    throw new Error(`PREPARATION_FENCING_ABORT: Generation ${genId} preparation digest mismatch`);
  }
  if (!freshGen.preparationExpiresAt || freshGen.preparationExpiresAt.toMillis() <= now) {
    throw new Error(`PREPARATION_LOCK_EXPIRED_ABORT: Generation ${genId} preparation lock expired for worker '${workerExecutionId}' at epoch ${expectedEpoch}`);
  }
}

/**
 * Helper: Transaction-fenced deletion of a single stale batch document.
 * Revalidates parent preparation ownership/epoch and target batch safety at the exact deletion boundary.
 * Never deletes completed batches, manual_review batches, actively leased batches (including races where
 * pending -> processing occurs between query scan and transaction), or batches stamped by newer preparations.
 */
async function deleteStaleBatchIfPermitted(db, genDocRef, batchRef, workerExecutionId, preparationEpoch, workPlanDigest, totalBatches) {
  const genId = genDocRef.id;
  return await db.runTransaction(async (tx) => {
    // READ 1: Authoritative parent generation
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      throw new Error(`GENERATION_NOT_FOUND: Generation ${genId} vanished during stale batch cleanup`);
    }
    const freshGen = genSnap.data();
    assertPreparationOwnershipInTx(freshGen, genId, workerExecutionId, preparationEpoch, workPlanDigest);

    // READ 2: Re-read target batch document at deletion boundary
    const batchSnap = await tx.get(batchRef);
    if (!batchSnap.exists) {
      return { deleted: false, reason: 'ALREADY_DELETED' }; // Idempotent on crash/retry
    }

    const bData = batchSnap.data();

    // Protect batches belonging to any newer preparation epoch
    if (typeof bData.preparationEpoch === 'number' && bData.preparationEpoch > preparationEpoch) {
      throw new Error(`PREPARATION_FENCING_ABORT: Batch ${batchRef.id} belongs to newer preparation epoch ${bData.preparationEpoch} (> ${preparationEpoch})`);
    }

    // Revalidate staleness criteria (must still be out-of-range or malformed ID)
    const isStale = typeof bData.batchIndex !== 'number' || bData.batchIndex >= totalBatches || !batchSnap.id.startsWith('batch_');
    if (!isStale) {
      return { deleted: false, reason: 'NO_LONGER_STALE' };
    }

    // Protect completed batches and manual_review batches unconditionally
    if (bData.status === 'completed') {
      return { deleted: false, reason: 'PROTECTED_COMPLETED' };
    }
    if (bData.status === 'manual_review') {
      return { deleted: false, reason: 'PROTECTED_MANUAL_REVIEW' };
    }

    // Protect batches actively leased or transitioning from pending -> processing during scan
    const now = Date.now();
    const isLeaseActive = bData.status === 'processing' && bData.leaseExpiresAt && bData.leaseExpiresAt.toMillis() > now;
    if (isLeaseActive) {
      return { deleted: false, reason: 'PROTECTED_ACTIVE_LEASE' };
    }

    // Safe to delete unleased stale batch atomically within fenced transaction
    tx.delete(batchRef);
    return { deleted: true, reason: 'DELETED_STALE' };
  });
}

/**
 * Helper: Transaction-fenced batch creation/update preserving completed immutability & active lease contents.
 */
async function upsertPreparedBatchFenced(db, genDocRef, batchRef, workerExecutionId, preparationEpoch, workPlanDigest, genId, bIndex, batchId, chunkIds, batchDigest) {
  return await db.runTransaction(async (tx) => {
    // READ 1: Authoritative parent generation ownership & epoch
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      throw new Error(`GENERATION_NOT_FOUND: Generation ${genId} missing during batch upsert`);
    }
    assertPreparationOwnershipInTx(genSnap.data(), genId, workerExecutionId, preparationEpoch, workPlanDigest);

    // READ 2: Existing batch state
    const existingSnap = await tx.get(batchRef);
    const now = Date.now();

    if (existingSnap.exists) {
      const existing = existingSnap.data();

      // Completed batches remain strictly immutable
      if (existing.status === 'completed') {
        if (existing.batchDigest !== batchDigest) {
          throw new Error(`COMPLETED_BATCH_CORRUPT_CONFLICT: Completed batch ${batchId} for generation ${genId} has digest ${existing.batchDigest}, expected ${batchDigest}. Mutation of completed batch forbidden.`);
        }
        return { action: 'PRESERVED_COMPLETED' };
      }

      // Never modify submissionIds or batchDigest while actively leased
      const isLeaseActive = existing.status === 'processing' && existing.leaseExpiresAt && existing.leaseExpiresAt.toMillis() > now;
      if (isLeaseActive) {
        const hasMatchingDigest = existing.batchDigest === batchDigest;
        const hasMatchingIds = Array.isArray(existing.submissionIds) &&
          existing.submissionIds.length === chunkIds.length &&
          existing.submissionIds.every((id, idx) => id === chunkIds[idx]);

        if (!hasMatchingDigest || !hasMatchingIds) {
          throw new Error(`ACTIVE_BATCH_MUTATION_CONFLICT: Batch ${batchId} is actively leased to worker '${existing.leaseOwner}' with conflicting content. Cannot mutate active batch.`);
        }
        return { action: 'PRESERVED_ACTIVE_LEASE' };
      }
    }

    // Safe initialization / reset for new, pending, or expired-lease batches
    const preservedLeaseEpoch = existingSnap.exists && typeof existingSnap.data().leaseEpoch === 'number'
      ? existingSnap.data().leaseEpoch
      : 0;

    tx.set(batchRef, {
      generationId: genId,
      batchIndex: bIndex,
      batchId: batchId,
      submissionIds: chunkIds,
      batchDigest: batchDigest,
      preparationEpoch: preparationEpoch,
      status: 'pending',
      expectedCount: chunkIds.length,
      completedCount: 0,
      skippedCount: 0,
      fanoutAttempts: 0,
      leaseOwner: null,
      leaseEpoch: preservedLeaseEpoch,
      leaseAcquiredAt: null,
      leaseExpiresAt: null,
      lastHeartbeatAt: null,
      createdAt: existingSnap.exists && existingSnap.data().createdAt ? existingSnap.data().createdAt : new Date(now),
      updatedAt: new Date(now)
    }, { merge: true });

    return { action: 'UPSERTED' };
  });
}

/**
 * Helper: Bounded cursor paginated readback verification across all child batch documents.
 * Verifies every expected batch document exists, matches batchIndex, expectedCount,
 * canonical batchDigest, and element-by-element submission IDs.
 */
async function verifyPersistedBatches(genDocRef, genId, uniqueIds, totalBatches) {
  const BATCH_SIZE = 400;
  const batchesCol = genDocRef.collection('fanout_batches');
  const VERIFY_PAGE_SIZE = 50;
  let verifiedCount = 0;
  let lastVerifyDoc = null;
  let hasMoreVerify = true;

  while (hasMoreVerify) {
    let q = batchesCol.orderBy('batchIndex', 'asc').limit(VERIFY_PAGE_SIZE);
    if (lastVerifyDoc) {
      q = q.startAfter(lastVerifyDoc);
    }
    const snap = await q.get();

    if (snap.empty) {
      hasMoreVerify = false;
      break;
    }

    for (const doc of snap.docs) {
      const bData = doc.data();
      const bIdx = bData.batchIndex;

      if (typeof bIdx !== 'number' || bIdx < 0 || bIdx >= totalBatches) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} has invalid or out-of-bounds batchIndex ${bIdx} (totalBatches: ${totalBatches})`);
      }

      const expectedChunk = uniqueIds.slice(bIdx * BATCH_SIZE, (bIdx + 1) * BATCH_SIZE);
      const expectedBatchDigest = crypto.createHash('sha256')
        .update(`batch:v1:${genId}:${bIdx}:${expectedChunk.join(',')}`)
        .digest('hex');

      if (bData.generationId !== genId) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} generationId mismatch (${bData.generationId} != ${genId})`);
      }
      if (bData.batchId !== doc.id) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} batchId field mismatch (${bData.batchId} != ${doc.id})`);
      }
      if (bData.expectedCount !== expectedChunk.length) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} expectedCount mismatch (${bData.expectedCount} != ${expectedChunk.length})`);
      }
      if (bData.batchDigest !== expectedBatchDigest) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} batchDigest mismatch (${bData.batchDigest} != ${expectedBatchDigest})`);
      }
      if (!Array.isArray(bData.submissionIds) || bData.submissionIds.length !== expectedChunk.length) {
        throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} submissionIds length mismatch (${bData.submissionIds?.length} != ${expectedChunk.length})`);
      }
      for (let k = 0; k < expectedChunk.length; k++) {
        if (bData.submissionIds[k] !== expectedChunk[k]) {
          throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Batch ${doc.id} submissionId mismatch at position ${k} (${bData.submissionIds[k]} != ${expectedChunk[k]})`);
        }
      }

      verifiedCount++;
    }

    if (snap.size < VERIFY_PAGE_SIZE) {
      hasMoreVerify = false;
    } else {
      lastVerifyDoc = snap.docs[snap.docs.length - 1];
    }
  }

  if (verifiedCount !== totalBatches) {
    throw new Error(`FANOUT_PREPARATION_VERIFICATION_FAILED: Verified batch count ${verifiedCount} != expected totalBatches ${totalBatches}`);
  }
}

/**
 * Helper: Final Preparation Completion Boundary.
 * Transactionally re-reads authoritative generation doc, asserts preparationOwner, preparationEpoch,
 * unexpired lock, 'preparing' state, digest match, and work-plan metadata before committing 'prepared'.
 */
async function finalizePreparationLock(db, genDocRef, workerExecutionId, expectedEpoch, workPlanDigest, totalBatches, expectedCount) {
  const genId = genDocRef.id;
  return await db.runTransaction(async (tx) => {
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      throw new Error(`GENERATION_NOT_FOUND: Generation ${genId} missing at final preparation boundary`);
    }
    const freshGen = genSnap.data();

    // Assert full ownership, epoch fencing token, unexpired lock, 'preparing' state, and stored digest match
    assertPreparationOwnershipInTx(freshGen, genId, workerExecutionId, expectedEpoch, workPlanDigest);

    // Validate canonical digest format and work-plan metadata match
    if (!/^[0-9a-f]{64}$/.test(workPlanDigest)) {
      throw new Error(`PREPARED_DIGEST_MISSING_OR_INVALID_ABORT: Digest '${workPlanDigest}' is not a valid 64-char hex SHA-256`);
    }
    if (freshGen.preparationTotalBatches !== totalBatches || freshGen.preparationExpectedCount !== expectedCount) {
      throw new Error(`WORKPLAN_METADATA_MISMATCH_ABORT: Generation ${genId} stored metadata (${freshGen.preparationTotalBatches}/${freshGen.preparationExpectedCount}) != expected (${totalBatches}/${expectedCount})`);
    }

    const now = new Date();
    tx.update(genDocRef, {
      fanoutPreparationStatus: 'prepared',
      workPlanDigest: workPlanDigest,
      totalFanoutBatches: totalBatches,
      expectedSubmissionCount: expectedCount,
      preparationOwner: null,
      preparationExpiresAt: null,
      preparationDigest: null,
      updatedAt: now
    });
  });
}

/**
 * Deterministically prepares bounded fan-out child batch documents for a generation's work plan.
 * Must execute and verify complete batch creation BEFORE Tier 1 publication commits.
 *
 * Invariants Enforced (Phase 0.1.14):
 * 1. Fresh Document Read & Monotonic preparationEpoch: Never relies on stale genData passed in memory.
 *    Acquires atomic 15-minute lock stamped with strictly monotonic preparationEpoch (+1 per acquisition).
 * 2. Every Critical Mutation Fenced: Stale batch cleanup, batch upserts, and final 'prepared' marker
 *    commit run inside Firestore transactions verifying preparationOwner, preparationEpoch,
 *    preparationDigest, and unexpired lock. Expired workers cannot finalize preparation.
 * 3. Safe Transaction-Fenced Cleanup: Bounded cursor pagination (CLEANUP_PAGE_SIZE = 50) revalidates
 *    batch state and parent epoch inside per-batch deletion transactions; never deletes completed,
 *    manual_review, actively leased, or newer-epoch batches.
 * 4. Active Batch Content Protection & Completed Immutability: Preserves active leases and completed state.
 * 5. Mandatory Canonical 64-Char Hex Digest & Bounded Readback Verification (limit 50).
 */
export async function prepareFanoutBatches(db, genDocRef, rawSubmissionIds, workerExecutionId) {
  const genId = genDocRef.id;

  // 1. Fail-Closed Input Validation
  if (!Array.isArray(rawSubmissionIds)) {
    throw new Error(`INVALID_SUBMISSION_IDS_ARRAY: rawSubmissionIds must be an array for generation ${genId}`);
  }

  for (let idx = 0; idx < rawSubmissionIds.length; idx++) {
    const id = rawSubmissionIds[idx];
    if (typeof id !== 'string' || id.length < 8 || id.length > 128 || !/^sub_[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error(`INVALID_SUBMISSION_ID_ABORT: Malformed submission ID at index ${idx}: '${String(id)}'`);
    }
  }

  // 2. Deterministic Deduplication and Lexicographical Sorting
  const uniqueIds = Array.from(new Set(rawSubmissionIds)).sort();

  // 3. Canonical Work-Plan Digest & Format Validation
  const workPlanDigest = crypto.createHash('sha256')
    .update(`workplan:v1:${genId}:${uniqueIds.join(',')}`)
    .digest('hex');

  if (!/^[0-9a-f]{64}$/.test(workPlanDigest)) {
    throw new Error(`INVALID_WORKPLAN_DIGEST_FORMAT: Computed digest '${workPlanDigest}' does not match 64-char hex format`);
  }

  const BATCH_SIZE = 400;
  const totalBatches = Math.ceil(uniqueIds.length / BATCH_SIZE) || (uniqueIds.length === 0 ? 0 : 1);
  const batchesCol = genDocRef.collection('fanout_batches');

  // 4. Atomic Preparation Lock Acquisition with Monotonic Epoch Token
  const lockResult = await acquirePreparationLock(db, genDocRef, workerExecutionId, workPlanDigest, totalBatches, uniqueIds.length);

  if (!lockResult.acquired) {
    if (lockResult.status === 'already_prepared') {
      console.log(`[Fanout Preparation] Generation ${genId} already prepared with verified digest ${workPlanDigest}. Verifying child batches on retry...`);
      await verifyPersistedBatches(genDocRef, genId, uniqueIds, totalBatches);
      console.log(`[Fanout Preparation] Idempotent readback verification passed for generation ${genId}.`);
      return;
    }

    if (lockResult.status === 'locked') {
      throw new Error(`PREPARATION_LOCKED_BY_OTHER_WORKER: Generation ${genId} fan-out preparation is actively locked by worker '${lockResult.owner}' until ${lockResult.expiresAt.toDate().toISOString()}. Concurrency conflict.`);
    }
  }

  const acquiredEpoch = lockResult.preparationEpoch;

  // 5. Bounded Transaction-Fenced Stale Batch Cleanup
  const CLEANUP_PAGE_SIZE = 50;
  let lastCleanupDoc = null;
  let hasMoreCleanup = true;

  while (hasMoreCleanup) {
    let q = batchesCol.orderBy('batchIndex', 'asc').limit(CLEANUP_PAGE_SIZE);
    if (lastCleanupDoc) {
      q = q.startAfter(lastCleanupDoc);
    }
    const snap = await q.get();

    if (snap.empty) {
      hasMoreCleanup = false;
      break;
    }

    for (const existingDoc of snap.docs) {
      const existingData = existingDoc.data();
      if (typeof existingData.batchIndex !== 'number' || existingData.batchIndex >= totalBatches || !existingDoc.id.startsWith('batch_')) {
        const res = await deleteStaleBatchIfPermitted(
          db,
          genDocRef,
          existingDoc.ref,
          workerExecutionId,
          acquiredEpoch,
          workPlanDigest,
          totalBatches
        );
        if (res.deleted) {
          console.warn(`[Fanout Preparation] Atomically deleted unleased stale batch doc ${existingDoc.id} under epoch ${acquiredEpoch}.`);
        } else {
          console.log(`[Fanout Preparation] Retained candidate doc ${existingDoc.id}: ${res.reason}.`);
        }
      }
    }

    if (snap.size < CLEANUP_PAGE_SIZE) {
      hasMoreCleanup = false;
    } else {
      lastCleanupDoc = snap.docs[snap.docs.length - 1];
    }
  }

  // 6. Transaction-Fenced Deterministic Batch Persistence & Active Batch Protection
  for (let bIndex = 0; bIndex < totalBatches; bIndex++) {
    const chunkIds = uniqueIds.slice(bIndex * BATCH_SIZE, (bIndex + 1) * BATCH_SIZE);
    const batchId = `batch_${String(bIndex).padStart(5, '0')}`;
    const batchRef = batchesCol.doc(batchId);
    const batchDigest = crypto.createHash('sha256')
      .update(`batch:v1:${genId}:${bIndex}:${chunkIds.join(',')}`)
      .digest('hex');

    await upsertPreparedBatchFenced(
      db,
      genDocRef,
      batchRef,
      workerExecutionId,
      acquiredEpoch,
      workPlanDigest,
      genId,
      bIndex,
      batchId,
      chunkIds,
      batchDigest
    );
  }

  // 7. Bounded Cursor Paginated Deep Readback Verification
  await verifyPersistedBatches(genDocRef, genId, uniqueIds, totalBatches);

  // 8. Atomic Fenced Finalization Boundary (revalidates owner, epoch, unexpired lock, preparing state & digest)
  await finalizePreparationLock(db, genDocRef, workerExecutionId, acquiredEpoch, workPlanDigest, totalBatches, uniqueIds.length);

  console.log(`[Fanout Preparation] Successfully prepared, verified, and committed generation ${genId} under epoch ${acquiredEpoch} (${totalBatches} batches, ${uniqueIds.length} submissions).`);
}

/**
 * Helper: Atomically validates parent eligibility and claims a generation fan-out execution attempt slot.
 * Prevents a superseded or stale runner from reverting 'finalized' or 'manual_review' to 'in_progress'.
 */
async function acquireGenerationFanoutSlot(db, genDocRef) {
  return await db.runTransaction(async (tx) => {
    const deployStateRef = db.collection('system_config').doc('deployment_state');
    const deployStateDoc = await tx.get(deployStateRef);
    const deployState = deployStateDoc.exists ? deployStateDoc.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };

    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      throw new Error(`GENERATION_NOT_FOUND: Generation ${genDocRef.id} missing at fan-out start`);
    }
    const freshGen = genSnap.data();

    if (freshGen.status !== 'published' || freshGen.fanoutPreparationStatus !== 'prepared') {
      throw new Error(`GENERATION_STATE_CHANGED_ABORT: Generation ${freshGen.generationId} not eligible for fan-out (status=${freshGen.status}, prep=${freshGen.fanoutPreparationStatus})`);
    }
    if (freshGen.submissionFanoutStatus !== 'pending' && freshGen.submissionFanoutStatus !== 'in_progress' && freshGen.submissionFanoutStatus !== 'partial') {
      throw new Error(`GENERATION_STATE_CHANGED_ABORT: Generation ${freshGen.generationId} fan-out status is '${freshGen.submissionFanoutStatus}'`);
    }

    if (freshGen.generationSequence < deployState.latestPublishedSequence) {
      throw new Error(`STALE_GLOBAL_GENERATION_ABORT: Generation ${freshGen.generationId} (seq ${freshGen.generationSequence}) < published sequence ${deployState.latestPublishedSequence}`);
    }
    if (freshGen.generationSequence > deployState.latestPublishedSequence) {
      throw new Error(`UNPUBLISHED_GENERATION_ABORT: Generation ${freshGen.generationId} (seq ${freshGen.generationSequence}) > published sequence ${deployState.latestPublishedSequence}`);
    }
    if (freshGen.generationSequence === deployState.latestPublishedSequence && freshGen.generationId !== deployState.latestPublishedGenerationId) {
      throw new Error(`HALT_CONFLICT: Sequence collision at ${freshGen.generationSequence}`);
    }

    const nextAttempts = (freshGen.fanoutAttempts || 0) + 1;
    const now = new Date();
    tx.update(genDocRef, {
      submissionFanoutStatus: 'in_progress',
      fanoutAttempts: nextAttempts,
      lastFanoutAttemptAt: now,
      updatedAt: now
    });

    return {
      attempts: nextAttempts,
      genId: freshGen.generationId,
      genSeq: freshGen.generationSequence,
      capturedRev: freshGen.capturedRevision
    };
  });
}

/**
 * Helper: Atomically acquires an exclusive 15-minute processing lease on a fanout batch,
 * asserting parent generation eligibility and advancing monotonic leaseEpoch (+1).
 */
async function acquireBatchLease(db, genDocRef, batchRef, workerExecutionId) {
  return await db.runTransaction(async (tx) => {
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      return { acquired: false, reason: 'GENERATION_NOT_FOUND' };
    }
    const freshGen = genSnap.data();
    if (freshGen.status !== 'published' || freshGen.submissionFanoutStatus === 'manual_review' || freshGen.submissionFanoutStatus === 'completed') {
      return { acquired: false, reason: 'GENERATION_NOT_ELIGIBLE' };
    }

    const bSnap = await tx.get(batchRef);
    if (!bSnap.exists) {
      return { acquired: false, reason: 'BATCH_NOT_FOUND' };
    }
    const bData = bSnap.data();

    if (bData.status === 'completed') {
      return { acquired: false, reason: 'ALREADY_COMPLETED' };
    }
    if (bData.status === 'manual_review') {
      return { acquired: false, reason: 'MANUAL_REVIEW' };
    }

    const now = Date.now();
    const leaseExpiresAtMillis = bData.leaseExpiresAt ? bData.leaseExpiresAt.toMillis() : 0;
    const isLeaseActive = bData.status === 'processing' && leaseExpiresAtMillis > now;

    if (isLeaseActive && bData.leaseOwner !== workerExecutionId) {
      return { acquired: false, reason: 'ACTIVE_LEASE_HELD_BY_ANOTHER', owner: bData.leaseOwner };
    }

    const nextLeaseEpoch = (typeof bData.leaseEpoch === 'number' ? bData.leaseEpoch : 0) + 1;
    const leaseExpiry = new Date(now + 15 * 60 * 1000);
    const batchAttempts = (bData.fanoutAttempts || 0) + 1;

    tx.update(batchRef, {
      status: 'processing',
      leaseOwner: workerExecutionId,
      leaseEpoch: nextLeaseEpoch,
      leaseAcquiredAt: new Date(now),
      leaseExpiresAt: leaseExpiry,
      lastHeartbeatAt: new Date(now),
      fanoutAttempts: batchAttempts,
      lastAttemptAt: new Date(now),
      updatedAt: new Date(now)
    });

    return { acquired: true, leaseEpoch: nextLeaseEpoch, batchData: bData };
  });
}

/**
 * Option A: Transactional Heartbeat / Lease Renewal Protocol with Monotonic leaseEpoch Fencing.
 * Transactionally asserts leaseOwner, leaseEpoch, parent generation eligibility, lease expiry,
 * and a 60-minute max lease ceiling before extending leaseExpiresAt by 15 minutes.
 */
export async function renewBatchLease(db, genDocRef, batchRef, workerExecutionId, expectedLeaseEpoch) {
  return await db.runTransaction(async (tx) => {
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      throw new Error(`GENERATION_STATE_CHANGED_ABORT: Parent generation ${genDocRef.id} missing during lease renewal`);
    }
    const freshGen = genSnap.data();
    if (freshGen.status !== 'published' || (freshGen.submissionFanoutStatus !== 'in_progress' && freshGen.submissionFanoutStatus !== 'partial' && freshGen.submissionFanoutStatus !== 'pending')) {
      throw new Error(`GENERATION_STATE_CHANGED_ABORT: Parent generation ${genDocRef.id} shifted to '${freshGen.status}/${freshGen.submissionFanoutStatus}'`);
    }

    const bSnap = await tx.get(batchRef);
    if (!bSnap.exists) {
      throw new Error(`BATCH_NOT_FOUND: Batch ${batchRef.id} missing during lease renewal`);
    }
    const bData = bSnap.data();
    const now = Date.now();

    if (bData.status !== 'processing') {
      throw new Error(`LEASE_RENEWAL_LOST_ABORT: Batch ${batchRef.id} status is '${bData.status}', expected 'processing'`);
    }
    if (bData.leaseOwner !== workerExecutionId || bData.leaseEpoch !== expectedLeaseEpoch) {
      throw new Error(`LEASE_RENEWAL_LOST_ABORT: Batch ${batchRef.id} lease ownership/epoch mismatch (held by '${bData.leaseOwner}'@${bData.leaseEpoch}, expected '${workerExecutionId}'@${expectedLeaseEpoch}). Aborting.`);
    }
    if (!bData.leaseExpiresAt || bData.leaseExpiresAt.toMillis() <= now) {
      throw new Error(`LEASE_RENEWAL_EXPIRED_ABORT: Batch ${batchRef.id} lease expired before renewal could commit`);
    }

    const acquiredAt = bData.leaseAcquiredAt ? bData.leaseAcquiredAt.toMillis() : now;
    if (now - acquiredAt > 60 * 60 * 1000) {
      throw new Error(`MAX_LEASE_WINDOW_EXCEEDED: Batch ${batchRef.id} active lease exceeded maximum allowable 60-minute window`);
    }

    const newExpiry = new Date(now + 15 * 60 * 1000);
    tx.update(batchRef, {
      leaseExpiresAt: newExpiry,
      lastHeartbeatAt: new Date(now),
      updatedAt: new Date(now)
    });

    return { renewed: true, newExpiry };
  });
}

/**
 * Concurrency-Safe Atomic Generation Finalization Boundary.
 * Rechecks authoritative parent state, Global Deployment Fence, zero non-completed batches
 * (explicitly rejecting manual_review/pending/processing), completed batch aggregate count === totalFanoutBatches
 * (detecting any missing batch document), zero out-of-bounds batches, and exact scalar counter consistency
 * in ONE atomic Firestore transaction.
 */
export async function finalizeGenerationIfComplete(db, genDocRef) {
  return await db.runTransaction(async (tx) => {
    const genSnap = await tx.get(genDocRef);
    if (!genSnap.exists) {
      return { finalized: false, reason: 'GENERATION_NOT_FOUND' };
    }
    const freshGen = genSnap.data();

    // Idempotency: already completed and finalized
    if (freshGen.status === 'finalized' && freshGen.submissionFanoutStatus === 'completed') {
      return { finalized: true, alreadyFinalized: true };
    }

    // Refuse finalization on ineligible or manual_review states
    if (freshGen.status !== 'published' || freshGen.fanoutPreparationStatus !== 'prepared' || freshGen.submissionFanoutStatus === 'manual_review') {
      return { finalized: false, reason: 'INELIGIBLE_GENERATION_STATE' };
    }

    // Read Global Deployment Fence
    const deployStateRef = db.collection('system_config').doc('deployment_state');
    const deployStateSnap = await tx.get(deployStateRef);
    const deployState = deployStateSnap.exists ? deployStateSnap.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };
    if (freshGen.generationSequence !== deployState.latestPublishedSequence || freshGen.generationId !== deployState.latestPublishedGenerationId) {
      return { finalized: false, reason: 'STALE_GLOBAL_GENERATION_ABORT' };
    }

    // Transactional query 1: Assert ZERO pending, processing, or manual_review batches remain
    const batchesCol = genDocRef.collection('fanout_batches');
    const nonCompletedSnap = await tx.get(
      batchesCol.where('status', 'in', ['pending', 'processing', 'manual_review']).limit(1)
    );
    if (!nonCompletedSnap.empty) {
      return { finalized: false, reason: 'BLOCKED_BY_NON_COMPLETED_BATCH', status: nonCompletedSnap.docs[0].data().status };
    }

    // Transactional query 2: Assert zero out-of-bounds batch documents (batchIndex >= totalFanoutBatches)
    const totalExpectedBatches = freshGen.totalFanoutBatches || 0;
    const outOfBoundsSnap = await tx.get(
      batchesCol.where('batchIndex', '>=', totalExpectedBatches).limit(1)
    );
    if (!outOfBoundsSnap.empty) {
      return { finalized: false, reason: 'OUT_OF_BOUNDS_BATCH_PRESENT' };
    }

    // Transactional query 3: Exact completed count aggregate (catches missing batch documents!)
    const completedCountSnap = await tx.get(
      batchesCol.where('status', '==', 'completed').count()
    );
    const actualCompletedBatches = completedCountSnap.data().count;
    if (actualCompletedBatches !== totalExpectedBatches) {
      return {
        finalized: false,
        reason: 'MISSING_OR_INCOMPLETE_BATCH_COUNT',
        actual: actualCompletedBatches,
        expected: totalExpectedBatches
      };
    }

    // Verify parent scalar counter consistency
    if ((freshGen.completedFanoutBatches || 0) !== totalExpectedBatches || (freshGen.completedSubmissionCount || 0) !== (freshGen.expectedSubmissionCount || 0)) {
      return { finalized: false, reason: 'PARENT_COUNTER_MISMATCH' };
    }

    const now = new Date();
    tx.update(genDocRef, {
      submissionFanoutStatus: 'completed',
      reconciliationStatus: 'reconciled',
      status: 'finalized',
      finalizedAt: now,
      updatedAt: now
    });

    return { finalized: true, alreadyFinalized: false };
  });
}

/**
 * Identifies fencing/superseded errors where an old worker MUST abort with zero Firestore mutations.
 */
function isFencingOrSupersededError(err) {
  if (!err || !err.message) return false;
  const fencedPrefixes = [
    'LEASE_LOST_ABORT',
    'LEASE_EXPIRED_ABORT',
    'LEASE_RENEWAL_LOST_ABORT',
    'LEASE_RENEWAL_EXPIRED_ABORT',
    'PREPARATION_FENCING_ABORT',
    'PREPARATION_LOCK_EXPIRED_ABORT',
    'PREPARATION_LOCKED_BY_OTHER_WORKER',
    'STALE_GLOBAL_GENERATION_ABORT',
    'UNPUBLISHED_GENERATION_ABORT',
    'GENERATION_STATE_CHANGED_ABORT',
    'FENCING_ABORT_NEWER_LEASE_OWNER'
  ];
  return fencedPrefixes.some(prefix => err.message.includes(prefix));
}

/**
 * Executes or resumes generation-aware, conditional submission status fan-out
 * using bounded subcollection batches (/system_deployments/{generationId}/fanout_batches/{batchId}).
 *
 * Invariants Enforced (Phase 0.1.14):
 * 1. Fenced Generation Claim & Batch Lease Epoch (leaseEpoch): All parent, batch, submission, counter,
 *    finalization, and error mutations execute inside Firestore transactions revalidating ownership
 *    (workerExecutionId + monotonic leaseEpoch) and Global Deployment Fence.
 * 2. Zero Mutations by Superseded Workers: Fencing/superseded errors abort immediately without modifying
 *    submissions, parent generation, newer leases, or writing misleading audit records.
 * 3. Option A Heartbeat Lease Renewal: Calls renewBatchLease() with leaseEpoch check and 60m ceiling.
 * 4. Concurrency-Safe Atomic Generation Finalization: Calls finalizeGenerationIfComplete().
 * 5. Fenced Atomic Manual-Review & Retry Handling: Protects completed/newer batches, handles missing
 *    parent/child documents gracefully with anomaly records, and maintains deterministic /admin_logs.
 */
export async function executeSubmissionFanout(db, genDocRef, genData) {
  // Unique Worker Execution Identifier
  const runId = process.env.GITHUB_RUN_ID || 'local_worker';
  const runAttempt = process.env.GITHUB_RUN_ATTEMPT || '1';
  const workerExecutionId = `${runId}_${runAttempt}_${crypto.randomUUID()}`;

  // 1. Transactional Generation Claim (never blindly overwrites finalized/manual_review/stale generation)
  let slot;
  try {
    slot = await acquireGenerationFanoutSlot(db, genDocRef);
  } catch (claimErr) {
    console.warn(`[Fanout] Generation ${genDocRef.id} skipped/aborted at transactional entry: ${claimErr.message}`);
    return;
  }

  const { attempts, genId, genSeq, capturedRev } = slot;
  const BATCH_PAGE_SIZE = 10;
  let lastBatchDoc = null;
  let hasMoreBatches = true;
  let activeBatchRef = null;
  let activeBatchId = null;
  let activeLeaseEpoch = null;

  try {
    while (hasMoreBatches) {
      let batchQuery = genDocRef.collection('fanout_batches')
        .where('status', 'in', ['pending', 'processing'])
        .orderBy('batchIndex', 'asc')
        .limit(BATCH_PAGE_SIZE);

      if (lastBatchDoc) {
        batchQuery = batchQuery.startAfter(lastBatchDoc);
      }

      const batchesPageSnap = await batchQuery.get();

      if (batchesPageSnap.empty) {
        hasMoreBatches = false;
        break;
      }

      for (const batchDoc of batchesPageSnap.docs) {
        // 2. Transactional Lease Acquisition with Monotonic leaseEpoch
        const leaseResult = await acquireBatchLease(db, genDocRef, batchDoc.ref, workerExecutionId);
        if (!leaseResult.acquired) {
          console.log(`[Fanout] Skipping batch ${batchDoc.id}: Lease not acquired (${leaseResult.reason}${leaseResult.owner ? ` by ${leaseResult.owner}` : ''}).`);
          continue;
        }

        activeBatchRef = batchDoc.ref;
        activeBatchId = batchDoc.id;
        activeLeaseEpoch = leaseResult.leaseEpoch;

        const batchData = leaseResult.batchData;
        const batchId = batchDoc.id;
        const submissionIds = batchData.submissionIds || [];

        let batchCompleted = 0;
        let batchSkipped = 0;
        const MINI_CHUNK_SIZE = 50;

        // 3. Process submission IDs in transactional mini-chunks with pure callbacks & lease renewal
        for (let i = 0; i < submissionIds.length; i += MINI_CHUNK_SIZE) {
          const chunkIds = submissionIds.slice(i, i + MINI_CHUNK_SIZE);

          // Option A: Heartbeat Lease Renewal before mini-chunk execution
          const currentBatchSnap = await batchDoc.ref.get();
          if (currentBatchSnap.exists) {
            const currentBatch = currentBatchSnap.data();
            if (currentBatch.leaseOwner !== workerExecutionId || currentBatch.leaseEpoch !== activeLeaseEpoch) {
              throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} lease superseded prior to mini-chunk`);
            }
            const remainingMs = currentBatch.leaseExpiresAt ? (currentBatch.leaseExpiresAt.toMillis() - Date.now()) : 0;
            if (remainingMs < 5 * 60 * 1000) {
              console.log(`[Fanout] Lease for batch ${batchId} (epoch ${activeLeaseEpoch}) has ${Math.round(remainingMs / 1000)}s remaining. Renewing...`);
              await renewBatchLease(db, genDocRef, batchDoc.ref, workerExecutionId, activeLeaseEpoch);
            }
          } else {
            throw new Error(`BATCH_NOT_FOUND: Batch ${batchId} vanished before mini-chunk`);
          }

          const chunkResult = await db.runTransaction(async (transaction) => {
            // Pure callback: local outcome counters ONLY
            let chunkCompleted = 0;
            let chunkSkipped = 0;

            // READ 1: Lease Ownership, leaseEpoch & Expiry Verification inside transaction
            const batchVerifySnap = await transaction.get(batchDoc.ref);
            if (!batchVerifySnap.exists) {
              throw new Error(`BATCH_NOT_FOUND: Batch ${batchId} was deleted during processing`);
            }
            const freshBatch = batchVerifySnap.data();
            if (freshBatch.status !== 'processing') {
              throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} status shifted to '${freshBatch.status}'`);
            }
            if (freshBatch.leaseOwner !== workerExecutionId || freshBatch.leaseEpoch !== activeLeaseEpoch) {
              throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} lease mismatch (${freshBatch.leaseOwner}@${freshBatch.leaseEpoch} != ${workerExecutionId}@${activeLeaseEpoch})`);
            }
            if (!freshBatch.leaseExpiresAt || freshBatch.leaseExpiresAt.toMillis() <= Date.now()) {
              throw new Error(`LEASE_EXPIRED_ABORT: Batch ${batchId} lease expired during mini-chunk execution`);
            }

            // READ 2: Global Deployment State Verification at same consistency boundary
            const deployStateRef = db.collection('system_config').doc('deployment_state');
            const deployStateDoc = await transaction.get(deployStateRef);
            const deployState = deployStateDoc.exists ? deployStateDoc.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };

            if (genSeq < deployState.latestPublishedSequence) {
              throw new Error(`STALE_GLOBAL_GENERATION_ABORT: Generation ${genId} (seq ${genSeq}) < published sequence ${deployState.latestPublishedSequence}. Aborting fan-out.`);
            }
            if (genSeq > deployState.latestPublishedSequence) {
              throw new Error(`UNPUBLISHED_GENERATION_ABORT: Generation ${genId} (seq ${genSeq}) > published sequence ${deployState.latestPublishedSequence}. Awaiting publication.`);
            }
            if (genSeq === deployState.latestPublishedSequence && genId !== deployState.latestPublishedGenerationId) {
              throw new Error(`HALT_CONFLICT: Sequence collision at ${genSeq}. Generation ${genId} != published generation ${deployState.latestPublishedGenerationId}.`);
            }

            // READ 3: Authoritative Parent Generation State inside same transaction
            const genVerifySnap = await transaction.get(genDocRef);
            if (!genVerifySnap.exists) {
              throw new Error(`GENERATION_STATE_CHANGED_ABORT: Generation ${genId} vanished during mini-chunk`);
            }
            const freshGen = genVerifySnap.data();
            if (freshGen.status !== 'published' || freshGen.fanoutPreparationStatus !== 'prepared' ||
                (freshGen.submissionFanoutStatus !== 'pending' && freshGen.submissionFanoutStatus !== 'in_progress' && freshGen.submissionFanoutStatus !== 'partial')) {
              throw new Error(`GENERATION_STATE_CHANGED_ABORT: Generation ${genId} shifted to '${freshGen.status}/${freshGen.submissionFanoutStatus}'`);
            }

            // READ 4..N: Submissions & Products in mini-chunk
            const subRefs = chunkIds.map(id => db.collection('submissions').doc(id));
            const subSnapshots = await Promise.all(subRefs.map(ref => transaction.get(ref)));

            const productIdsToCheck = [];
            for (let j = 0; j < subSnapshots.length; j++) {
              const snap = subSnapshots[j];
              if (snap.exists) {
                const data = snap.data();
                const prodId = data.targetProductId || `prod_${data.repoNumericId}_${data.productData?.slug || ''}`;
                productIdsToCheck.push(prodId);
              } else {
                productIdsToCheck.push(null);
              }
            }

            const productRefs = productIdsToCheck.map(pId => pId ? db.collection('products').doc(pId) : null);
            const productSnapshots = await Promise.all(productRefs.map(pRef => pRef ? transaction.get(pRef) : Promise.resolve(null)));

            // Evaluate each submission deterministically (Fail-Closed)
            for (let j = 0; j < subSnapshots.length; j++) {
              const snap = subSnapshots[j];
              const subId = chunkIds[j];
              const ref = subRefs[j];
              const prodSnap = productSnapshots[j];

              if (!snap.exists) {
                chunkSkipped++;
                continue;
              }

              const currentSub = snap.data();

              if (currentSub.status !== 'approved' && currentSub.status !== 'published') {
                chunkSkipped++;
                continue;
              }

              const approvalRev = currentSub.approvedCatalogRevision;
              if (typeof approvalRev !== 'number' || !Number.isInteger(approvalRev) || approvalRev <= 0) {
                console.warn(`[Fanout] Skipped submission ${subId}: invalid approvedCatalogRevision (${approvalRev}).`);
                chunkSkipped++;
                continue;
              }
              if (approvalRev > capturedRev) {
                console.warn(`[Fanout] Skipped submission ${subId}: approvedCatalogRevision (${approvalRev}) > capturedRevision (${capturedRev}).`);
                chunkSkipped++;
                continue;
              }

              const targetProductId = currentSub.targetProductId || `prod_${currentSub.repoNumericId}_${currentSub.productData?.slug || ''}`;
              if (!prodSnap || !prodSnap.exists) {
                console.warn(`[Fanout] Skipped submission ${subId}: target product ${targetProductId} missing.`);
                chunkSkipped++;
                continue;
              }
              const prodData = prodSnap.data();
              if (prodData.id !== targetProductId || prodData.status !== 'active') {
                console.warn(`[Fanout] Skipped submission ${subId}: target product ineligible (id=${prodData.id}, status=${prodData.status}).`);
                chunkSkipped++;
                continue;
              }

              const currentPublishedSeq = currentSub.publishedGenerationSequence || 0;
              if (currentPublishedSeq > genSeq) {
                chunkSkipped++;
                continue;
              }
              if (currentPublishedSeq === genSeq) {
                if (currentSub.publishedGenerationId !== genId) {
                  throw new Error(`HALT_CONFLICT: Submission ${subId} published sequence collision at ${genSeq}. Conflicting generation ${currentSub.publishedGenerationId}.`);
                }
                if (currentSub.status === 'published') {
                  chunkCompleted++;
                  continue;
                }
              }

              transaction.update(ref, {
                status: 'published',
                publishedGenerationId: genId,
                publishedGenerationSequence: genSeq,
                publishedProductId: targetProductId,
                'processingLease.leaseHolder': null,
                updatedAt: new Date()
              });
              chunkCompleted++;
            }

            return { chunkCompleted, chunkSkipped };
          });

          // Accumulate counts ONLY AFTER transaction commit succeeds
          batchCompleted += chunkResult.chunkCompleted;
          batchSkipped += chunkResult.chunkSkipped;
        }

        // 4. Fenced Atomic Batch Completion Transaction & Parent Counter Synchronization
        await db.runTransaction(async (tx) => {
          const freshBatchSnap = await tx.get(batchDoc.ref);
          if (!freshBatchSnap.exists) throw new Error(`BATCH_NOT_FOUND: Batch ${batchId} missing at completion`);
          const freshBatchData = freshBatchSnap.data();

          const deployStateRef = db.collection('system_config').doc('deployment_state');
          const deployStateDoc = await tx.get(deployStateRef);
          const deployState = deployStateDoc.exists ? deployStateDoc.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };

          const freshGenSnap = await tx.get(genDocRef);
          if (!freshGenSnap.exists) throw new Error(`GENERATION_STATE_CHANGED_ABORT: Parent generation ${genId} missing at batch completion`);
          const freshGen = freshGenSnap.data();

          if (freshBatchData.status === 'completed') {
            if (freshBatchData.leaseEpoch === activeLeaseEpoch) {
              return; // Idempotent retry of THIS exact epoch's completion
            }
            throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} already completed under different epoch ${freshBatchData.leaseEpoch}`);
          }

          const now = Date.now();
          if (freshBatchData.status !== 'processing') {
            throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} status is '${freshBatchData.status}' at completion`);
          }
          if (freshBatchData.leaseOwner !== workerExecutionId || freshBatchData.leaseEpoch !== activeLeaseEpoch) {
            throw new Error(`LEASE_LOST_ABORT: Batch ${batchId} lease superseded at completion (${freshBatchData.leaseOwner}@${freshBatchData.leaseEpoch} != ${workerExecutionId}@${activeLeaseEpoch}).`);
          }
          if (!freshBatchData.leaseExpiresAt || freshBatchData.leaseExpiresAt.toMillis() < now) {
            throw new Error(`LEASE_EXPIRED_ABORT: Batch ${batchId} lease expired prior to completion commit.`);
          }

          if (genSeq < deployState.latestPublishedSequence) {
            throw new Error(`STALE_GLOBAL_GENERATION_ABORT: Generation ${genId} became stale prior to batch completion`);
          }
          if (freshGen.status !== 'published' || freshGen.submissionFanoutStatus === 'manual_review' || freshGen.submissionFanoutStatus === 'completed') {
            throw new Error(`GENERATION_STATE_CHANGED_ABORT: Parent generation ${genId} transitioned to '${freshGen.status}/${freshGen.submissionFanoutStatus}'`);
          }
          if (batchCompleted + batchSkipped !== freshBatchData.expectedCount) {
            throw new Error(`BATCH_COUNT_MISMATCH_ABORT: Computed outcomes (${batchCompleted + batchSkipped}) != expectedCount (${freshBatchData.expectedCount})`);
          }

          tx.update(batchDoc.ref, {
            status: 'completed',
            completedCount: batchCompleted,
            skippedCount: batchSkipped,
            leaseOwner: null,
            leaseExpiresAt: null,
            completedAt: new Date(now),
            updatedAt: new Date(now)
          });

          tx.update(genDocRef, {
            completedSubmissionCount: FirebaseFirestore.FieldValue.increment(batchCompleted + batchSkipped),
            completedFanoutBatches: FirebaseFirestore.FieldValue.increment(1),
            updatedAt: new Date(now)
          });
        });

        activeBatchRef = null;
        activeBatchId = null;
        activeLeaseEpoch = null;
        console.log(`[Fanout] Atomically completed batch ${batchId} (${batchCompleted} completed, ${batchSkipped} skipped) by ${workerExecutionId}.`);
      }

      if (batchesPageSnap.size < BATCH_PAGE_SIZE) {
        hasMoreBatches = false;
      } else {
        lastBatchDoc = batchesPageSnap.docs[batchesPageSnap.docs.length - 1];
      }
    }

    // 5. Concurrency-Safe Atomic Generation Finalization Boundary
    const finResult = await finalizeGenerationIfComplete(db, genDocRef);
    if (finResult.finalized) {
      console.log(`[Fanout] Generation ${genId} atomically finalized (alreadyFinalized=${!!finResult.alreadyFinalized}).`);
    } else {
      console.log(`[Fanout] Generation ${genId} not finalized in this pass: ${finResult.reason}.`);
    }

  } catch (err) {
    console.error(`[Fanout] Error processing fan-out for generation ${genId}: ${err.message}`);

    // Superseded / fencing errors MUST exit cleanly with ZERO Firestore writes
    if (isFencingOrSupersededError(err)) {
      console.warn(`[Fanout] Superseded/fenced worker '${workerExecutionId}' halting cleanly without modifying generation, batch, lease, or audit logs.`);
      return;
    }

    const isFatalManualReview = attempts >= 5 || (err.message && err.message.includes('HALT_CONFLICT'));

    try {
      if (isFatalManualReview) {
        const auditEventId = `fanout_mr_${genId}_${activeBatchId || 'root'}_attempt_${attempts}`;
        const auditLogRef = db.collection('admin_logs').doc(auditEventId);
        const deployStateRef = db.collection('system_config').doc('deployment_state');

        await db.runTransaction(async (tx) => {
          // READ 1: Authoritative parent generation
          const genSnap = await tx.get(genDocRef);
          // READ 2: Global deployment state
          const deployStateSnap = await tx.get(deployStateRef);
          const deployState = deployStateSnap.exists ? deployStateSnap.data() : { latestPublishedSequence: 0, latestPublishedGenerationId: null };
          // READ 3: Active batch (if held when error occurred)
          const bSnap = activeBatchRef ? await tx.get(activeBatchRef) : null;
          // READ 4: Deterministic audit log
          const auditSnap = await tx.get(auditLogRef);

          const now = new Date();
          const parentExists = genSnap.exists;
          const childMissing = !!(activeBatchRef && bSnap && !bSnap.exists);

          if (parentExists) {
            const fg = genSnap.data();
            if (fg.status === 'finalized' || fg.status === 'stale_aborted' || fg.submissionFanoutStatus === 'completed') {
              throw new Error(`GENERATION_STATE_CHANGED_ABORT: Cannot transition closed generation ${genId} (${fg.status}/${fg.submissionFanoutStatus}) to manual_review`);
            }
            if (fg.generationSequence < deployState.latestPublishedSequence && !(err.message && err.message.includes('HALT_CONFLICT'))) {
              throw new Error(`STALE_GLOBAL_GENERATION_ABORT: Cannot mark stale generation ${genId} to manual_review`);
            }
          }

          let canUpdateChild = false;
          if (bSnap && bSnap.exists) {
            const fb = bSnap.data();
            if (fb.status === 'completed') {
              canUpdateChild = false; // Never revert completed batch to manual_review
            } else if (fb.leaseOwner !== workerExecutionId || fb.leaseEpoch !== activeLeaseEpoch) {
              throw new Error(`FENCING_ABORT_NEWER_LEASE_OWNER: Cannot transition batch ${bSnap.id}; lease held by '${fb.leaseOwner}'@${fb.leaseEpoch}, expected '${workerExecutionId}'@${activeLeaseEpoch}`);
            } else {
              canUpdateChild = true;
            }
          }

          if (canUpdateChild) {
            tx.update(activeBatchRef, {
              status: 'manual_review',
              leaseOwner: null,
              leaseExpiresAt: null,
              lastError: err.message,
              failedAt: now,
              updatedAt: now
            });
          }

          if (parentExists && genSnap.data().submissionFanoutStatus !== 'manual_review') {
            tx.update(genDocRef, {
              submissionFanoutStatus: 'manual_review',
              reconciliationStatus: 'manual_review',
              lastFanoutError: `Fan-out failed: ${err.message}`,
              manualReviewAt: now,
              updatedAt: now
            });
          }

          if (!auditSnap.exists) {
            tx.set(auditLogRef, {
              eventId: auditEventId,
              action: 'SUBMISSION_FANOUT_MANUAL_REVIEW',
              generationId: genId,
              batchId: activeBatchId || null,
              workerExecutionId: workerExecutionId,
              leaseEpoch: activeLeaseEpoch,
              attempts: attempts,
              parentMissing: !parentExists,
              childMissing: childMissing,
              error: err.message,
              createdAt: now,
              updatedAt: now
            });
          }
        });

        console.log(`[Fanout] Fenced manual-review transition committed with deterministic audit ${auditEventId}.`);
      } else {
        // Transient retryable error: fenced transaction releasing ONLY our own active lease
        await db.runTransaction(async (tx) => {
          const genSnap = await tx.get(genDocRef);
          if (!genSnap.exists) return;
          const fg = genSnap.data();

          const deployStateSnap = await tx.get(db.collection('system_config').doc('deployment_state'));
          const deployState = deployStateSnap.exists ? deployStateSnap.data() : { latestPublishedSequence: 0 };
          if (fg.generationSequence < deployState.latestPublishedSequence) return;

          const bSnap = activeBatchRef ? await tx.get(activeBatchRef) : null;
          const now = new Date();

          if (bSnap && bSnap.exists) {
            const fb = bSnap.data();
            if (fb.status === 'processing' && fb.leaseOwner === workerExecutionId && fb.leaseEpoch === activeLeaseEpoch) {
              tx.update(activeBatchRef, {
                status: 'pending',
                leaseOwner: null,
                leaseExpiresAt: null,
                lastError: err.message,
                updatedAt: now
              });
            }
          }

          if (fg.status === 'published' && (fg.submissionFanoutStatus === 'in_progress' || fg.submissionFanoutStatus === 'pending')) {
            tx.update(genDocRef, {
              submissionFanoutStatus: 'partial',
              lastFanoutError: err.message,
              updatedAt: now
            });
          }
        });
      }
    } catch (recoveryErr) {
      if (isFencingOrSupersededError(recoveryErr)) {
        console.warn(`[Fanout] Recovery aborted cleanly due to fencing/supersession: ${recoveryErr.message}`);
        return;
      }
      throw recoveryErr;
    }
  }
}```

---

## 4. Hardened Security Rules (`firestore.rules`)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isAuthenticated() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isAuthenticated() && request.auth.uid == userId;
    }

    function isFreshlyAuthenticated() {
      return isAuthenticated() 
        && request.auth.token.firebase.sign_in_provider == 'github.com'
        && ('github.com' in request.auth.token.firebase.identities)
        && request.auth.token.auth_time != null
        && ((request.time.toMillis() / 1000) - request.auth.token.auth_time < 300)
        && (request.auth.token.auth_time <= (request.time.toMillis() / 1000) + 5);
    }

    // Action-specific payload validators
    function validModerationPayload(action, payload) {
      return payload is map && (
        (action == 'APPROVE_SUBMISSION' && validApprovePayload(payload)) ||
        (action == 'REJECT_SUBMISSION' && validRejectPayload(payload)) ||
        (action == 'VERIFY_DEVELOPER' && validVerifyDevPayload(payload)) ||
        (action == 'REVOKE_DEVELOPER' && validRevokeDevPayload(payload)) ||
        (action == 'DELIST_PRODUCT' && validDelistPayload(payload)) ||
        (action == 'FEATURE_PRODUCT' && validFeaturePayload(payload))
      );
    }

    function validApprovePayload(payload) {
      return payload.keys().hasOnly(['reviewNotes'])
        && (!('reviewNotes' in payload) || (payload.reviewNotes is string && payload.reviewNotes.size() <= 1000));
    }

    function validRejectPayload(payload) {
      return payload.keys().hasOnly(['rejectionReason', 'reviewNotes'])
        && ('rejectionReason' in payload)
        && payload.rejectionReason is string
        && payload.rejectionReason.size() >= 10
        && payload.rejectionReason.size() <= 1000
        && (!('reviewNotes' in payload) || (payload.reviewNotes is string && payload.reviewNotes.size() <= 1000));
    }

    function validVerifyDevPayload(payload) {
      return payload.keys().hasOnly(['verificationReason', 'evidenceUrl'])
        && ('verificationReason' in payload)
        && payload.verificationReason is string
        && payload.verificationReason.size() >= 10
        && payload.verificationReason.size() <= 500
        && (!('evidenceUrl' in payload) || (payload.evidenceUrl is string && payload.evidenceUrl.size() <= 200));
    }

    function validRevokeDevPayload(payload) {
      return payload.keys().hasOnly(['revocationReason'])
        && ('revocationReason' in payload)
        && payload.revocationReason is string
        && payload.revocationReason.size() >= 10
        && payload.revocationReason.size() <= 500;
    }

    function validDelistPayload(payload) {
      return payload.keys().hasOnly(['delistReason', 'noticePeriodDays'])
        && ('delistReason' in payload)
        && payload.delistReason is string
        && payload.delistReason.size() >= 10
        && payload.delistReason.size() <= 1000
        && (!('noticePeriodDays' in payload) || (payload.noticePeriodDays is number && payload.noticePeriodDays >= 0 && payload.noticePeriodDays <= 30));
    }

    function validFeaturePayload(payload) {
      return payload.keys().hasOnly(['featuredRank', 'featureNotes'])
        && ('featuredRank' in payload)
        && payload.featuredRank is number
        && payload.featuredRank >= 1
        && payload.featuredRank <= 100
        && (!('featureNotes' in payload) || (payload.featureNotes is string && payload.featureNotes.size() <= 500));
    }

    // Exhaustive Nested productData Schema Validators (Section 5 Invariants)
    function isValidProductData(p) {
      return p is map
        && p.keys().hasAll([
          'name', 'slug', 'repoUrl', 'repoOwner', 'repoName', 'releaseTag',
          'selectedAsset', 'shortDescription', 'fullDescription', 'category',
          'iconUrl', 'screenshots', 'supportedPlatforms', 'version', 'license'
        ])
        && p.keys().hasOnly([
          'name', 'slug', 'repoUrl', 'repoOwner', 'repoName', 'releaseTag',
          'selectedAsset', 'shortDescription', 'fullDescription', 'category',
          'iconUrl', 'screenshots', 'supportedPlatforms', 'version', 'license',
          'liveDemoUrl'
        ])
        // Basic Information
        && p.name is string && p.name.size() >= 3 && p.name.size() <= 60
        && p.slug is string && p.slug.size() >= 3 && p.slug.size() <= 30
        && p.slug.matches('^[a-z0-9]+(-[a-z0-9]+)*$')
        && p.repoUrl is string && p.repoUrl.size() <= 200
        && p.repoUrl.matches('^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$')
        && p.repoOwner is string && p.repoOwner.size() >= 1 && p.repoOwner.size() <= 39
        && p.repoOwner.matches('^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?$')
        && p.repoName is string && p.repoName.size() >= 1 && p.repoName.size() <= 100
        && p.repoName.matches('^[A-Za-z0-9_.-]+$')
        // Strict consistency between repoUrl and repoOwner/repoName
        && p.repoUrl == 'https://github.com/' + p.repoOwner + '/' + p.repoName
        && p.releaseTag is string && p.releaseTag.size() >= 1 && p.releaseTag.size() <= 50
        && p.shortDescription is string && p.shortDescription.size() >= 10 && p.shortDescription.size() <= 200
        && p.fullDescription is string && p.fullDescription.size() >= 20 && p.fullDescription.size() <= 10000
        && p.category is string && p.category in [
          'developer-tools', 'utilities', 'productivity', 'graphics-media',
          'games', 'education', 'security', 'other'
        ]
        // Version: Structural format check in Rules (1-32 chars); authoritative SemVer 2.0.0 validated by worker
        && p.version is string && p.version.size() >= 1 && p.version.size() <= 32
        && p.version.matches('^[0-9A-Za-z.+-]+$')
        // License: Structural format check in Rules (1-50 chars); authoritative SPDX catalog validated by worker
        && p.license is string && p.license.size() >= 1 && p.license.size() <= 50
        // Selected Asset Map (all 5 fields validated)
        && isValidSelectedAsset(p.selectedAsset)
        // Media (iconUrl + screenshots list elements)
        && p.iconUrl is string && (p.iconUrl == '' || (p.iconUrl.size() <= 500 && p.iconUrl.matches('^https://.*')))
        && isValidScreenshots(p.screenshots)
        // Platforms (enum list validation with explicit non-duplication check)
        && isValidPlatforms(p.supportedPlatforms)
        // Optional liveDemoUrl
        && (!('liveDemoUrl' in p) || p.liveDemoUrl == null || (p.liveDemoUrl is string && p.liveDemoUrl.size() <= 500 && p.liveDemoUrl.matches('^https://.*')));
    }

    function isValidSelectedAsset(asset) {
      return asset is map
        && asset.keys().hasAll(['name', 'extension', 'sizeBytes', 'downloadUrl', 'assetId'])
        && asset.keys().hasOnly(['name', 'extension', 'sizeBytes', 'downloadUrl', 'assetId'])
        && asset.name is string && asset.name.size() >= 1 && asset.name.size() <= 128
        && asset.extension is string && asset.extension.size() >= 1 && asset.extension.size() <= 16
        && asset.sizeBytes is int && asset.sizeBytes > 0 && asset.sizeBytes <= 524288000 // 500 MiB limit
        && asset.downloadUrl is string && asset.downloadUrl.size() <= 500 && asset.downloadUrl.matches('^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/releases/download/.*')
        && asset.assetId is int && asset.assetId > 0;
    }

    function isValidScreenshots(shots) {
      return shots is list
        && shots.size() <= 6
        && (shots.size() < 1 || (shots[0] is string && shots[0].size() <= 500 && shots[0].matches('^https://.*')))
        && (shots.size() < 2 || (shots[1] is string && shots[1].size() <= 500 && shots[1].matches('^https://.*')))
        && (shots.size() < 3 || (shots[2] is string && shots[2].size() <= 500 && shots[2].matches('^https://.*')))
        && (shots.size() < 4 || (shots[3] is string && shots[3].size() <= 500 && shots[3].matches('^https://.*')))
        && (shots.size() < 5 || (shots[4] is string && shots[4].size() <= 500 && shots[4].matches('^https://.*')))
        && (shots.size() < 6 || (shots[5] is string && shots[5].size() <= 500 && shots[5].matches('^https://.*')));
    }

    function isValidPlatforms(platforms) {
      return platforms is list
        && platforms.size() >= 1
        && platforms.size() <= 6
        && platforms.hasOnly(['windows', 'macos', 'linux', 'android', 'ios', 'web'])
        && arePlatformsUnique(platforms);
    }

    function arePlatformsUnique(p) {
      return p.size() == 1
        || (p.size() == 2 && p[0] != p[1])
        || (p.size() == 3 && p[0] != p[1] && p[0] != p[2] && p[1] != p[2])
        || (p.size() == 4 && p[0] != p[1] && p[0] != p[2] && p[0] != p[3] && p[1] != p[2] && p[1] != p[3] && p[2] != p[3])
        || (p.size() == 5 && p[0] != p[1] && p[0] != p[2] && p[0] != p[3] && p[0] != p[4] && p[1] != p[2] && p[1] != p[3] && p[1] != p[4] && p[2] != p[3] && p[2] != p[4] && p[3] != p[4])
        || (p.size() == 6 && p[0] != p[1] && p[0] != p[2] && p[0] != p[3] && p[0] != p[4] && p[0] != p[5] && p[1] != p[2] && p[1] != p[3] && p[1] != p[4] && p[1] != p[5] && p[2] != p[3] && p[2] != p[4] && p[2] != p[5] && p[3] != p[4] && p[3] != p[5] && p[4] != p[5]);
    }

    // -------------------------------------------------------------------------
    // 1. Private User Documents (/users/{userId})
    // -------------------------------------------------------------------------
    match /users/{userId} {
      allow read: if isOwner(userId);
      allow create: if isOwner(userId)
        && request.resource.data.keys().hasOnly(['uid', 'email', 'displayName', 'avatarUrl', 'bio', 'settings', 'createdAt', 'updatedAt'])
        && request.resource.data.uid == userId
        && request.resource.data.createdAt == request.time
        && request.resource.data.updatedAt == request.time;
      allow update: if isOwner(userId)
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName', 'avatarUrl', 'bio', 'settings', 'updatedAt'])
        && request.resource.data.updatedAt == request.time;
      allow delete: if false;
    }

    // -------------------------------------------------------------------------
    // 2. Public Developer Profiles (/public_profiles/{userId})
    // -------------------------------------------------------------------------
    match /public_profiles/{userId} {
      allow read: if true;
      allow create: if isOwner(userId)
        && request.resource.data.keys().hasOnly(['userId', 'displayName', 'githubUsername', 'avatarUrl', 'bio', 'isVerifiedDeveloper', 'publishedProductIds', 'createdAt', 'updatedAt'])
        && request.resource.data.userId == userId
        && request.resource.data.isVerifiedDeveloper == false
        && request.resource.data.publishedProductIds == []
        && request.resource.data.createdAt == request.time
        && request.resource.data.updatedAt == request.time;
      allow update: if isOwner(userId)
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['displayName', 'avatarUrl', 'bio', 'updatedAt'])
        && request.resource.data.updatedAt == request.time;
      allow delete: if false;
    }

    // -------------------------------------------------------------------------
    // 3. Submissions (/submissions/{submissionId})
    // -------------------------------------------------------------------------
    match /submissions/{submissionId} {
      allow read: if isAuthenticated() && resource.data.developerUid == request.auth.uid;
      allow create: if isAuthenticated() 
        && request.resource.data.keys().hasOnly([
          'id', 'developerUid', 'submissionSource', 'repoNumericId', 'repoId',
          'targetProductId', 'productData', 'status', 'claimStatus',
          'createdAt', 'updatedAt'
        ])
        && request.resource.data.id == submissionId
        && request.resource.data.developerUid == request.auth.uid
        && request.resource.data.status == 'queued'
        && request.resource.data.claimStatus == 'claimed'
        && request.resource.data.submissionSource == 'dashboard'
        && isValidProductData(request.resource.data.productData)
        && request.resource.data.createdAt == request.time
        && request.resource.data.updatedAt == request.time;
      allow update: if isOwner(resource.data.developerUid)
        && (resource.data.status == 'queued' || resource.data.status == 'rejected')
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['productData', 'status', 'updatedAt'])
        && request.resource.data.status == 'queued'
        && isValidProductData(request.resource.data.productData)
        && request.resource.data.updatedAt == request.time;
      allow delete: if false;
    }

    // -------------------------------------------------------------------------
    // 4. Claim Requests (/claim_requests/{requestId})
    // -------------------------------------------------------------------------
    match /claim_requests/{requestId} {
      allow read: if isAuthenticated() && resource.data.requesterUid == request.auth.uid;
      allow create: if isAuthenticated()
        && request.resource.data.keys().hasOnly(['requestId', 'requesterUid', 'targetSubmissionId', 'status', 'createdAt'])
        && request.resource.data.requestId == requestId
        && request.resource.data.requesterUid == request.auth.uid
        && request.resource.data.targetSubmissionId is string
        && request.resource.data.targetSubmissionId.size() > 0
        && request.resource.data.targetSubmissionId.size() <= 128
        && request.resource.data.status == 'pending'
        && request.resource.data.createdAt == request.time;
      allow update, delete: if false;
    }

    // -------------------------------------------------------------------------
    // 5. Moderation Requests (/moderation_requests/{requestId})
    // -------------------------------------------------------------------------
    match /moderation_requests/{requestId} {
      allow read: if isAuthenticated() && resource.data.requestedByUid == request.auth.uid;
      allow create: if isFreshlyAuthenticated()
        && request.resource.data.keys().hasOnly([
          'id', 'action', 'targetId', 'targetDocumentPath', 'payload',
          'requestedByUid', 'githubUserId', 'stepUpProof', 'status', 'createdAt'
        ])
        && request.resource.data.id == requestId
        && request.resource.data.requestedByUid == request.auth.uid
        && request.resource.data.githubUserId == request.auth.token.firebase.identities['github.com'][0]
        && request.resource.data.action in [
          'APPROVE_SUBMISSION', 'REJECT_SUBMISSION', 'VERIFY_DEVELOPER',
          'REVOKE_DEVELOPER', 'DELIST_PRODUCT', 'FEATURE_PRODUCT'
        ]
        && (
          (request.resource.data.action in ['APPROVE_SUBMISSION', 'REJECT_SUBMISSION'] 
            && request.resource.data.targetId.matches('^[a-zA-Z0-9_-]+$')
            && request.resource.data.targetDocumentPath == 'submissions/' + request.resource.data.targetId)
          || (request.resource.data.action in ['VERIFY_DEVELOPER', 'REVOKE_DEVELOPER']
            && request.resource.data.targetId.matches('^[a-zA-Z0-9_-]+$')
            && (request.resource.data.targetDocumentPath == 'users/' + request.resource.data.targetId || request.resource.data.targetDocumentPath == 'public_profiles/' + request.resource.data.targetId))
          || (request.resource.data.action in ['DELIST_PRODUCT', 'FEATURE_PRODUCT']
            && request.resource.data.targetId.matches('^prod_[0-9]+_[a-z0-9-]+$')
            && request.resource.data.targetDocumentPath == 'products/' + request.resource.data.targetId)
        )
        && validModerationPayload(request.resource.data.action, request.resource.data.payload)
        && request.resource.data.stepUpProof is map
        && request.resource.data.stepUpProof.keys().hasOnly([
          'providerId', 'authTime', 'actionNonce', 'targetDocumentPath', 'actionHash'
        ])
        && request.resource.data.stepUpProof.providerId == 'github.com'
        && request.resource.data.stepUpProof.authTime == request.auth.token.auth_time
        && request.resource.data.stepUpProof.actionNonce is string
        && request.resource.data.stepUpProof.actionNonce.size() >= 16
        && request.resource.data.stepUpProof.actionNonce.size() <= 128
        && request.resource.data.stepUpProof.targetDocumentPath == request.resource.data.targetDocumentPath
        && request.resource.data.stepUpProof.actionHash is string
        && request.resource.data.stepUpProof.actionHash.size() == 64
        && request.resource.data.status == 'pending'
        && request.resource.data.createdAt == request.time;
      allow update, delete: if false;
    }

    // -------------------------------------------------------------------------
    // 6. Consumed Step-Up Nonces (/consumed_stepup_nonces/{nonceHash})
    // -------------------------------------------------------------------------
    match /consumed_stepup_nonces/{nonceHash} {
      allow read, write: if false; // Worker only via Admin SDK
    }

    // -------------------------------------------------------------------------
    // 7. Products (/products/{productId})
    // -------------------------------------------------------------------------
    match /products/{productId} {
      allow read: if resource.data.status == 'active';
      allow write: if false; // Worker only via Admin SDK
    }

    // -------------------------------------------------------------------------
    // 8. Categories (/categories/{categoryId})
    // -------------------------------------------------------------------------
    match /categories/{categoryId} {
      allow read: if true;
      allow write: if false;
    }

    // -------------------------------------------------------------------------
    // 9. Abuse Reports (/reports/{reportId})
    // -------------------------------------------------------------------------
    match /reports/{reportId} {
      allow create: if isAuthenticated()
        && request.resource.data.keys().hasOnly([
          'reportId', 'reporterUid', 'targetType', 'targetId',
          'reason', 'details', 'status', 'createdAt'
        ])
        && request.resource.data.reportId == reportId
        && request.resource.data.reporterUid == request.auth.uid
        && request.resource.data.targetType in ['product', 'submission', 'user']
        && request.resource.data.targetId is string
        && request.resource.data.targetId.size() > 0
        && request.resource.data.targetId.size() <= 128
        && request.resource.data.reason in ['malware', 'copyright', 'misleading', 'broken', 'other']
        && request.resource.data.details is string
        && request.resource.data.details.size() <= 2000
        && request.resource.data.status == 'open'
        && request.resource.data.createdAt == request.time;
      allow read, update, delete: if false;
    }

    // -------------------------------------------------------------------------
    // 10. Internal Collections & State (Default-Deny for Clients)
    // -------------------------------------------------------------------------
    match /admin_logs/{logId} {
      allow read, write: if false;
    }
    match /system_deployments/{generationId} {
      allow read, write: if false;
      match /fanout_batches/{batchId} {
        allow read, write: if false;
      }
    }
    match /system_config/deployment_state {
      allow read, write: if false;
    }
    match /system_config/catalog_state {
      allow read, write: if false;
    }
    match /system_config/global_settings {
      allow read: if true;
      allow write: if false;
    }
  }
}
```

---

## 5. Required Composite Indexes (`firestore.indexes.json`)

To ensure efficient queries for batch workers, reconcilers, and administration without table scans, the following composite indexes must be defined:

```json
{
  "indexes": [
    {
      "collectionGroup": "system_deployments",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "submissionFanoutStatus", "order": "ASCENDING" },
        { "fieldPath": "generationSequence", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "system_deployments",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "reconciliationStatus", "order": "ASCENDING" },
        { "fieldPath": "generationSequence", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "system_deployments",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "submissionFanoutStatus", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "fanout_batches",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "batchIndex", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "fanout_batches",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "leaseExpiresAt", "order": "ASCENDING" },
        { "fieldPath": "batchIndex", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "fanout_batches",
      "queryScope": "COLLECTION_GROUP",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "submissions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "publishedGenerationSequence", "order": "ASCENDING" }
      ]
    },
    {
      "collectionGroup": "submissions",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "developerUid", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "moderation_requests",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "ASCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```
