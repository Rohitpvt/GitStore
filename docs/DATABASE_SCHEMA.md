# Database Schema & Security Rules — GitStore

## 1. Firestore Collections

### `/users/{uid}`
User profile created on first GitHub OAuth sign-in (`role` is immutable by client; defaults to `"developer"`).
```json
{
  "uid": "firebase_uid",
  "githubId": "78869336",
  "githubUsername": "Rohitpvt",
  "displayName": "Rohit Ghosh",
  "bio": "...",
  "websiteUrl": "https://github.com/Rohitpvt",
  "preferredPlatform": "windows",
  "avatarUrl": "https://avatars.githubusercontent.com/u/78869336",
  "role": "developer",
  "createdAt": "TIMESTAMP",
  "updatedAt": "TIMESTAMP"
}
```

### `/users/{uid}/bookmarks/{productId}`
User's Saved Library bookmarks (`productId`, `displayName`, `repoOwner`, `repoName`, `assetName`, `category`, `iconUrl`, `savedAt`).

### `/system_config/queue_counter`
Tracks the monotonic sequential `lastNumber` for incoming submissions, plus `lastBatchRunAt` and `lastBatchCount` written by `process-batch.mjs`.

### `/submissions/{submissionId}`
Represents a product listing in the queue or post-batch state.
- **Valid `status` values:** `queued`, `needs_review`, `approved_for_batch`, `removal_queued`, `published`, `rejected`, `removed`.
- **Owner & Admin Capabilities:** Owners can create (`queued` / `removal_queued`), edit & re-queue (`published` / `rejected`), and cancel/delete pre-deployment submissions (`queued`, `needs_review`, `approved_for_batch`, `removal_queued`, `rejected`). Admins can also approve/reject `needs_review` items and delete any submission.

### `/products/{productId}/reviews/{reviewId}`
Public product ratings (`1–5`) and threaded replies (`parentId`). One top-level review per verified user per product (`reviewId == uid`).

### `/reports/{reportId}`
Broken-link (`broken_link`) and abuse reports submitted by verified users and resolved/dismissed by admins on `admin.html`.

### `/featured_overrides/{productId}`
Admin-managed `featured: true | false` overrides applied during the next 20-minute batch run.

## 2. Firestore Security Rules
The authoritative security rules live in [`firestore.rules`](../firestore.rules). Always copy and publish updates from [`firestore.rules`](../firestore.rules) in the Firebase Console Rules editor.
