# Contributing to GitStore

Thank you for your interest in contributing to **GitStore**!

GitStore is a specialized, open, high-performance software discovery and distribution marketplace powered directly by **GitHub** and **Firebase**.

---

## 🏛️ Architectural Guardrails

Before contributing, please review our core architectural invariants:

1. **Two External Platforms Only:** GitStore strictly operates on **GitHub** (Pages, Actions, Issues, Releases) and **Firebase** (Auth, Firestore, Security Rules, App Check). Do not submit PRs introducing AWS, Supabase, Vercel, Netlify, or third-party servers.
2. **Framework-Free Frontend:** The frontend is built with **HTML5, CSS3, and Vanilla JavaScript (ES6 Modules)**. PRs introducing React, Vue, Next.js, or complex bundler toolchains will not be accepted.
3. **Binary Non-Execution:** GitStore never re-hosts or executes third-party binaries. All download buttons link directly to official upstream GitHub Releases assets.
4. **Architecture & Roadmap:** All active work must adhere to the architecture and milestones documented in [`docs/ROADMAP.md`](docs/ROADMAP.md) and [`docs/SDD.md`](docs/SDD.md).

---

## 📦 How to Submit a Software Product to GitStore

Visit the live [GitStore Submit Page](https://rohitpvt.github.io/GitStore/submit.html), authenticate with GitHub, and use either the **Single Submission** wizard or the **Bulk URL Queue** to submit your repository URL(s). Repo owners, store owners, and admins auto-publish in the next 20-minute batch; third-party submissions route to `needs_review`.

---

## 💻 Code Contributions

### 1. Setting Up Local Development
1. Fork the repository and clone it locally:
   ```bash
   git clone https://github.com/<your-username>/GitStore.git
   cd GitStore
   ```
2. Because GitStore uses Vanilla JavaScript without bundlers, you can serve the project using any local HTTP static server:
   ```bash
   # Python 3
   python -m http.server 8000
   
   # Or Node.js http-server / serve
   npx serve .
   ```
3. Open `http://localhost:8000` in your browser.

### 2. Commit Message Guidelines
We follow the [Conventional Commits](https://www.conventionalcommits.org/) specification:
- `feat(catalog): add category filter drawer`
- `fix(auth): handle account linking error state`
- `docs(schema): update moderation_requests definition`
- `chore(deps): update test fixtures`

### 3. Pull Request Process
1. Ensure your branch is based on `main` and up to date.
2. Verify that your changes adhere to the visual standards in [`docs/FRONTEND_STYLE_ARCHITECTURE.md`](docs/FRONTEND_STYLE_ARCHITECTURE.md).
3. Confirm that all automated tests pass.
4. Open a Pull Request referencing any relevant issues.

---

## 📜 Code of Conduct
All contributors and maintainers are expected to adhere to our [Code of Conduct](CODE_OF_CONDUCT.md).
