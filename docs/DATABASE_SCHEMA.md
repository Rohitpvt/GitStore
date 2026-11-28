# Database Schema & Security Rules — GitStore

## 1. Firestore Collections

### `/users/{uid}`
Private user profile created on first GitHub OAuth sign-in.
```json
{
  "uid": "firebase_uid",
  "githubId": "12345678",
  "githubUsername": "Rohitpvt",
  "displayName": "Rohit",
  "avatarUrl": "https://avatars.githubusercontent.com/u/12345678",
  "role": "developer",
  "createdAt": "TIMESTAMP",
  "updatedAt": "TIMESTAMP"
}
```

### `/system_config/queue_counter`
Tracks the monotonic sequential queue number for incoming submissions.
```json
{
  "lastNumber": 42,
  "lastBatchRunAt": "TIMESTAMP",
  "lastBatchCount": 3
}
```

### `/submissions/{submissionId}`
Represents a product listing in the queue or post-batch state.
```json
{
  "id": "sub_abc123",
  "queueNumber": 43,
  "developerUid": "firebase_uid",
  "submitterGithubId": "12345678",
  "repoUrl": "https://github.com/Rohitpvt/Cocoa-Notch",
  "repoOwner": "Rohitpvt",
  "repoName": "Cocoa-Notch",
  "assetName": "Cocoa-Notch-Setup.exe",
  "releaseTag": "v1.0.0",
  "productData": {
    "displayName": "Cocoa Notch",
    "slug": "cocoa-notch",
    "tagline": "Dynamic Island notch utility for Windows",
    "description": "...",
    "category": "desktop-app",
    "platforms": ["windows"],
    "iconUrl": "https://raw.githubusercontent.com/...",
    "promoImages": ["https://raw.githubusercontent.com/..."]
  },
  "status": "queued",
  "rejectionReason": null,
  "publishedProductId": null,
  "createdAt": "TIMESTAMP",
  "updatedAt": "TIMESTAMP"
}
```
**Valid `status` values:** `queued`, `needs_review`, `approved_for_batch`, `published`, `rejected`.

## 2. Firestore Security Rules (`firestore.rules`)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }
    function isOwner(uid) {
      return isSignedIn() && request.auth.uid == uid;
    }

    match /users/{uid} {
      allow read: if isOwner(uid);
      allow create, update: if isOwner(uid)
        && request.resource.data.uid == uid
        && (!('role' in request.resource.data) || request.resource.data.role == 'developer');
    }

    match /system_config/queue_counter {
      allow read: if isSignedIn();
      allow update: if isSignedIn()
        && request.resource.data.lastNumber == resource.data.lastNumber + 1
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['lastNumber']);
    }

    match /submissions/{submissionId} {
      allow read: if isSignedIn() && resource.data.developerUid == request.auth.uid;
      allow create: if isSignedIn()
        && request.resource.data.developerUid == request.auth.uid
        && request.resource.data.status == 'queued'
        && request.resource.data.keys().hasOnly([
          'id', 'queueNumber', 'developerUid', 'submitterGithubId',
          'repoUrl', 'repoOwner', 'repoName', 'assetName', 'releaseTag',
          'productData', 'status', 'createdAt', 'updatedAt'
        ]);
      allow update, delete: if false; // Managed by Batch Worker / Admin SDK
    }
  }
}
```
