// Firebase Web SDK v10+ Modular Configuration for GitStore
// Replace the placeholder values below with your Firebase project's Web App config.
// See docs/SETUP_GUIDE.md for step-by-step instructions.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GithubAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyBwO4GRViqgwV6edLCYpikbdQtewqbV-_I",
  authDomain: "gitstore-80835.firebaseapp.com",
  projectId: "gitstore-80835",
  storageBucket: "gitstore-80835.firebasestorage.app",
  messagingSenderId: "583389509636",
  appId: "1:583389509636:web:fb3a6fb380962bb06d9d51",
  measurementId: "G-CH0XGY5VVR"
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith("YOUR_") &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.startsWith("YOUR_")
  );
}

let app = null;
let auth = null;
let db = null;
let githubProvider = null;

if (isFirebaseConfigured()) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  githubProvider = new GithubAuthProvider();
  githubProvider.addScope("read:user");
}

export { app, auth, db, githubProvider };
