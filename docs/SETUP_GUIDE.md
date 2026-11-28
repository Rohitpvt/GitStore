# Setup Guide — GitStore

## 1. Prerequisites
- A **GitHub** account and repository (`Rohitpvt/GitStore`)
- A **Firebase** project on the **Spark (Free)** plan
- **Node.js 20+** (for running the batch processor locally if testing)

## 2. Firebase Configuration
1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project named `GitStore`.
2. **Enable Authentication:**
   - Navigate to **Build → Authentication → Sign-in method**.
   - Enable **GitHub** provider.
3. **Create GitHub OAuth App:**
   - In GitHub **Settings → Developer settings → OAuth Apps → New OAuth App**.
   - Set **Authorization callback URL** to the Firebase callback URL shown in the Firebase Console (`https://<project-id>.firebaseapp.com/__/auth/handler`).
   - Copy **Client ID** and **Client Secret** into Firebase GitHub provider settings.
4. **Enable Cloud Firestore:**
   - Create Firestore database in **Production mode**.
   - Deploy `firestore.rules` from this repository.
   - Create initial document `/system_config/queue_counter` with `{ "lastNumber": 0 }`.
5. **Copy Web App Config:**
   - Register a Web App in Firebase Project Settings and paste the public `firebaseConfig` object into `assets/js/firebase-config.js`.

## 3. GitHub Repository Secrets
1. In Firebase Console → **Project Settings → Service Accounts**, click **Generate new private key**.
2. In your GitHub repository → **Settings → Secrets and variables → Actions**, add:
   - `FIREBASE_SERVICE_ACCOUNT`: Paste the full JSON content of the service account key.

## 4. Local Development
Because GitStore uses ES6 modules and `fetch()`, serve the root directory with any static HTTP server:
```bash
npx serve .
# or
python -m http.server 8080
```
Open `http://localhost:8080` in your browser.
