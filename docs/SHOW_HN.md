# Show HN: GitStore – A Play Store–style storefront for GitHub Releases (GitHub Pages + Firebase)

**Title:** Show HN: GitStore – Turn GitHub Releases (.exe, .apk, .dmg) into a searchable app store on GitHub Pages

Hey HN!

I built **GitStore** to solve a simple annoyance: GitHub is great for hosting source code and release binaries, but if you ship a `.exe` installer, `.apk`, or desktop utility (like my app `Cocoa-Notch`), there's no clean, Play Store–like page for regular users to browse screenshots and grab the download.

### How it works:
- **100% Static Storefront on GitHub Pages:** Pure HTML, CSS, and vanilla ES6 JS. Visitors browse pre-compiled `data/catalog.json` with zero database reads.
- **Zero Binary Hosting:** All download buttons point directly to the author's **GitHub Releases** asset.
- **Firebase Auth + Queue Stack:** Developers sign in with GitHub OAuth, paste their repo URL, pick their release asset (e.g. `.exe`), and add promo image URLs. Submissions go into a Firestore queue with a sequential `queueNumber`.
- **20-minute Batch Deployment:** To avoid GitHub Pages build limits when multiple people submit at once, a GitHub Actions cron job runs every 20 minutes, verifies repos/assets via the GitHub API, compiles static JSON in one commit, and deploys Pages.

Repo: https://github.com/Rohitpvt/GitStore

Would love feedback on the batching architecture and storefront UX!
