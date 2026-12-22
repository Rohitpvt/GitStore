// GitStore README Builder — 100% Free Templates, Zero-Server Markdown + Mermaid + SVG Banners

export const FALLBACK_TEMPLATES = [
  {
    id: "obsidian-showcase",
    name: "Obsidian Showcase",
    mode: "both",
    featured: true,
    animated: false,
    tags: ["Creative", "Featured"],
    source: "GitStore Original",
    author: "@Rohitpvt",
    preview: "./assets/readme-banners/obsidian-showcase.svg",
    desc: "Full dark neon hero card, live stats strip, GitStore badges & project cards."
  },
  {
    id: "contribution-skyline",
    name: "Contribution Skyline",
    mode: "profile",
    featured: true,
    animated: true,
    tags: ["Creative", "Animated"],
    source: "GitStore Original",
    author: "@Rohitpvt",
    preview: "./assets/readme-banners/contribution-skyline.svg",
    desc: "3D isometric neon contribution skyline banner + activity metrics."
  },
  {
    id: "pixel-dev-room",
    name: "Pixel Dev Room",
    mode: "profile",
    featured: true,
    animated: true,
    tags: ["Creative", "Animated"],
    source: "GitStore Original",
    author: "@Rohitpvt",
    preview: "./assets/readme-banners/pixel-dev-room.svg",
    desc: "Animated pixel-art developer desk with glowing terminal & night window."
  },
  {
    id: "matrix-commit-grid",
    name: "Matrix Commit Grid",
    mode: "profile",
    featured: false,
    animated: false,
    tags: ["Technical"],
    source: "GitStore Original",
    author: "@Rohitpvt",
    preview: "./assets/readme-banners/matrix-commit-grid.svg",
    desc: "Green dot-matrix portrait & git-log terminal aesthetic."
  }
];

export async function loadReadmeTemplates() {
  try {
    const res = await fetch("./data/readme-templates.json", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.templates) && json.templates.length > 0) {
        return json.templates;
      }
    }
  } catch {}
  return FALLBACK_TEMPLATES;
}

export const DEFAULT_PROFILE_BLOCKS = [
  { id: "hero", label: "Header & Bio", enabled: true },
  { id: "gitstore", label: "GitStore Apps Showcase", enabled: true },
  { id: "stats", label: "GitHub Metrics Table", enabled: true },
  { id: "projects", label: "Top Repositories", enabled: true },
  { id: "stack", label: "Tech Stack Badges", enabled: true },
  { id: "diagram", label: "Architecture Diagram (Mermaid)", enabled: false },
  { id: "socials", label: "Socials & Contact", enabled: true }
];

export const DEFAULT_PROJECT_BLOCKS = [
  { id: "hero", label: "Project Hero & Badges", enabled: true },
  { id: "features", label: "Key Features", enabled: true },
  { id: "install", label: "Quick Start & Installation", enabled: true },
  { id: "diagram", label: "Architecture Diagram (Mermaid)", enabled: true },
  { id: "structure", label: "Project Structure & Stack", enabled: true },
  { id: "contributing", label: "Contributing & License", enabled: true }
];

const TECH_BADGE_MAP = {
  javascript: ["JavaScript", "F7DF1E", "black", "javascript"],
  typescript: ["TypeScript", "3178C6", "white", "typescript"],
  python: ["Python", "3776AB", "white", "python"],
  react: ["React", "20232A", "61DAFB", "react"],
  nextjs: ["Next.js", "000000", "white", "nextdotjs"],
  nodejs: ["Node.js", "339933", "white", "nodedotjs"],
  firebase: ["Firebase", "FFCA28", "black", "firebase"],
  tailwind: ["Tailwind_CSS", "06B6D4", "white", "tailwindcss"],
  docker: ["Docker", "2496ED", "white", "docker"],
  rust: ["Rust", "000000", "white", "rust"],
  go: ["Go", "00ADD8", "white", "go"],
  flutter: ["Flutter", "02569B", "white", "flutter"],
  kotlin: ["Kotlin", "7F52FF", "white", "kotlin"],
  git: ["Git", "F05032", "white", "git"]
};

const BANNER_TEMPLATE_IDS = new Set([
  "obsidian-showcase",
  "contribution-skyline",
  "pixel-dev-room",
  "matrix-commit-grid",
  "ascii-portrait",
  "signal-pulse",
  "code-pet",
  "aquarium-tank",
  "commit-metro",
  "project-map",
  "blueprint-cad"
]);

function badgeUrl(label, color = "00ff66", logo = "", logoColor = "white") {
  const cleanLabel = encodeURIComponent(String(label).replace(/-/g, "--"));
  const q = new URLSearchParams({ style: "for-the-badge", labelColor: "0a0a0d" });
  if (logo) {
    q.set("logo", logo);
    q.set("logoColor", logoColor);
  }
  return `https://img.shields.io/badge/${cleanLabel}-${color}?${q.toString()}`;
}

export function renderTechBadgesMarkdown(stackCsv = "") {
  const items = String(stackCsv)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0) return "";
  return items
    .map((raw) => {
      const key = raw.toLowerCase().replace(/[\s.]+/g, "");
      const preset = TECH_BADGE_MAP[key];
      if (preset) {
        return `![${preset[0]}](https://img.shields.io/badge/${preset[0]}-${preset[1]}?style=for-the-badge&logo=${preset[3]}&logoColor=${preset[2]})`;
      }
      return `![${raw}](${badgeUrl(raw, "05d9e8")})`;
    })
    .join(" ");
}

export async function fetchGitHubBuilderData(mode, targetInput, catalogProducts = []) {
  const clean = String(targetInput || "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");

  if (mode === "project") {
    const parts = clean.split("/").filter(Boolean);
    const owner = parts[0] || "Rohitpvt";
    const repo = parts[1] || "GitStore";
    const repoRes = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`).catch(() => null);
    const repoData = repoRes && repoRes.ok ? await repoRes.json() : null;
    const storeMatch = (catalogProducts || []).find(
      (p) => p.repoOwner?.toLowerCase() === owner.toLowerCase() && p.repoName?.toLowerCase() === repo.toLowerCase()
    );
    return {
      mode: "project",
      owner,
      repo,
      branch: repoData?.default_branch || "main",
      displayName: repoData?.name || repo,
      tagline: repoData?.description || "Open-source software built on GitHub.",
      stars: repoData?.stargazers_count ?? 0,
      forks: repoData?.forks_count ?? 0,
      language: repoData?.language || "JavaScript",
      license: repoData?.license?.spdx_id || "MIT",
      homepage: repoData?.homepage || storeMatch?.downloadUrl || "",
      topics: Array.isArray(repoData?.topics) ? repoData.topics : [],
      avatarUrl: repoData?.owner?.avatar_url || `https://avatars.githubusercontent.com/${encodeURIComponent(owner)}?size=160`,
      gitstoreId: storeMatch?.id || null,
      rateLimited: Boolean(repoRes && (repoRes.status === 403 || repoRes.status === 429))
    };
  }

  const username = clean.split("/")[0] || "Rohitpvt";
  const [userRes, reposRes] = await Promise.all([
    fetch(`https://api.github.com/users/${encodeURIComponent(username)}`).catch(() => null),
    fetch(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=8&sort=stars`).catch(() => null)
  ]);
  const userData = userRes && userRes.ok ? await userRes.json() : null;
  const reposData = reposRes && reposRes.ok ? await reposRes.json() : [];
  const repos = Array.isArray(reposData) ? reposData.filter((r) => !r.fork) : [];

  const totalStars = repos.reduce((sum, r) => sum + (Number(r.stargazers_count) || 0), 0);
  const langs = [...new Set(repos.map((r) => r.language).filter(Boolean))].slice(0, 6);
  const gitstoreApps = (catalogProducts || []).filter(
    (p) => p.repoOwner && p.repoOwner.toLowerCase() === username.toLowerCase()
  );

  return {
    mode: "profile",
    username: userData?.login || username,
    name: userData?.name || userData?.login || username,
    bio: userData?.bio || "Building open-source tools, web apps, and developer utilities on GitHub.",
    location: userData?.location || "",
    blog: userData?.blog || "",
    followers: userData?.followers ?? 0,
    publicRepos: userData?.public_repos ?? repos.length,
    totalStars,
    languages: langs.length ? langs : ["JavaScript", "Python", "TypeScript"],
    avatarUrl: userData?.avatar_url || `https://avatars.githubusercontent.com/${encodeURIComponent(username)}?size=160`,
    repos: repos.slice(0, 4).map((r) => ({
      name: r.name,
      description: r.description || "GitHub repository",
      stars: r.stargazers_count || 0,
      language: r.language || "Code",
      url: r.html_url
    })),
    gitstoreApps,
    rateLimited: Boolean(userRes && (userRes.status === 403 || userRes.status === 429))
  };
}

function renderCustomTemplate(tplString, state) {
  const { data, custom } = state;
  const username = data.username || data.owner || "developer";
  const name = custom.displayName || data.name || data.displayName || username;
  const role = custom.role || "Open Source Developer";
  const bio = custom.bio || data.bio || data.tagline || "";
  const stack = renderTechBadgesMarkdown(custom.stack || (data.languages || []).join(", "));
  const repos = (data.repos || [])
    .map((r) => `- **[${r.name}](${r.url})** (\`${r.language}\` · ★ ${r.stars}) — ${r.description}`)
    .join("\n") || `- [${username} on GitHub](https://github.com/${encodeURIComponent(username)})`;
  const socials = [
    `[GitHub](https://github.com/${encodeURIComponent(username)})`,
    `[GitStore](https://rohitpvt.github.io/GitStore/developer.html?u=${encodeURIComponent(username)})`
  ].join(" · ");

  return String(tplString)
    .replaceAll("{{username}}", username)
    .replaceAll("{{name}}", name)
    .replaceAll("{{role}}", role)
    .replaceAll("{{bio}}", bio)
    .replaceAll("{{avatar}}", data.avatarUrl || "")
    .replaceAll("{{repos}}", repos)
    .replaceAll("{{stack}}", stack)
    .replaceAll("{{socials}}", socials);
}

export function generateReadmeMarkdown(state, activeTemplateObj = null) {
  if (activeTemplateObj?.markdownTemplate) {
    return renderCustomTemplate(activeTemplateObj.markdownTemplate, state);
  }

  const { mode, templateId, data, custom, blocks } = state;
  const activeBlocks = (blocks || []).filter((b) => b.enabled);
  const isCentered = ["obsidian-showcase", "contribution-skyline", "pixel-dev-room", "signal-pulse", "gitstore-creator", "bento-showcase", "launch-spotlight", "code-pet", "aquarium-tank", "commit-metro", "project-map", "everything-hub", "resume-readme"].includes(templateId);
  const isTerminal = templateId === "minimal-terminal" || templateId === "matrix-commit-grid";
  const siteBase = "https://rohitpvt.github.io/GitStore";
  const sections = [];

  if (mode === "profile") {
    const username = data.username || "developer";
    const name = custom.displayName || data.name || username;
    const role = custom.role || "Full-Stack Developer & Open Source Builder";
    const bio = custom.bio || data.bio || "";
    const stack = custom.stack || (data.languages || []).join(", ");
    const repos = data.repos || [];
    const langs = data.languages || ["TypeScript", "JavaScript", "Python"];

    if (templateId === "front-page") {
      const topRows = repos.slice(0, 3).map((r) => `- **[${r.name}](${r.url})** — ${r.description} (★ ${r.stars})`).join("<br/>") || "No public repos yet";
      const langRows = langs.slice(0, 4).map((l, i) => `<code>${l}</code>`).join(" · ");
      return `<div align="center">
  <sub>VOL. ${new Date().getFullYear()} · No. ${data.publicRepos} · github.com/${username}</sub>
  <h1>The ${name} Times</h1>
  <sub>ALL THE CODE THAT'S FIT TO SHIP</sub>
</div>

---

**${role}** — ${bio}

<table>
  <tr>
    <td width="44%" valign="top"><strong>TOP STORIES</strong><br/><br/>${topRows}</td>
    <td width="28%" valign="top"><strong>BY THE NUMBERS</strong><br/><br/>Repos: <strong>${data.publicRepos}</strong><br/>Stars: <strong>${data.totalStars}</strong><br/>Followers: <strong>${data.followers}</strong></td>
    <td width="28%" valign="top"><strong>LANGUAGES</strong><br/><br/>${langRows}</td>
  </tr>
</table>

### Editorial
> ${bio}

---
<sub>CLASSIFIEDS · <a href="https://github.com/${username}">GitHub</a> · <a href="${siteBase}/developer.html?u=${encodeURIComponent(username)}">GitStore Shelf</a></sub>`;
    }

    if (templateId === "case-file") {
      const workRows = repos.slice(0, 4).map((r) =>
        `  <tr><td><a href="${r.url}"><strong>${r.name}</strong></a></td><td>${r.description}</td><td><code>${r.language}</code></td><td>★ ${r.stars}</td></tr>`
      ).join("\n");
      return `# ${name}\n\n${role} · \`@${username}\`\n\n[GitHub](https://github.com/${username}) · [GitStore](${siteBase}/developer.html?u=${encodeURIComponent(username)})\n\n## Now\n\n${bio}\n\n## Selected work\n\n<table>\n  <tr><th>Project</th><th>What it does</th><th>Stack</th><th>Stars</th></tr>\n${workRows}\n</table>\n\n## Stack\n\n${stack}\n\n---\n\n<sub>${data.publicRepos} public repositories · ${data.totalStars} stars · ${data.followers} followers</sub>`;
    }

    if (templateId === "everything-hub") {
      const repoList = repos.map((r) => `- **[${r.name}](${r.url})** (\`${r.language}\` · ★ ${r.stars}) — ${r.description}`).join("\n");
      return `<p align="center">\n  <img src="${siteBase}/assets/readme-banners/obsidian-showcase.svg" alt="${name} Banner" width="100%" />\n</p>\n\n<div align="center">\n  <h1>${name}</h1>\n  <p><strong>${role}</strong></p>\n  <p>${bio}</p>\n</div>\n\n<details open>\n<summary><strong>📌 Top projects</strong></summary>\n\n${repoList}\n\n</details>\n\n<details>\n<summary><strong>🧰 Stack</strong></summary>\n\n${renderTechBadgesMarkdown(stack)}\n\n</details>\n\n<details>\n<summary><strong>📊 By the numbers</strong></summary>\n\n| Repos | Stars | Followers |\n| :---: | :---: | :---: |\n| **${data.publicRepos}** | **${data.totalStars}** | **${data.followers}** |\n\n</details>\n\n<details>\n<summary><strong>👋 Say hello</strong></summary>\n\n- [GitHub](https://github.com/${username})\n- [GitStore Shelf](${siteBase}/developer.html?u=${encodeURIComponent(username)})\n\n</details>`;
    }

    if (templateId === "resume-readme") {
      const projRows = repos.slice(0, 4).map((r) =>
        `| **[${r.name}](${r.url})** | ${r.description} | \`${r.language}\` | ★ ${r.stars} |`
      ).join("\n");
      return `<p align="center">\n  <img src="${siteBase}/assets/readme-banners/resume-wave.svg" alt="${name} Resume Banner" width="100%" />\n</p>\n\n<div align="center">\n  <h1>${name}</h1>\n  <p><strong>${role}</strong></p>\n  <p>\n    <img src="${badgeUrl(`@${username}`, "7c3aed", "github", "white")}" alt="GitHub" />\n    <img src="${badgeUrl(`${data.publicRepos} Repos`, "4c1d95")}" alt="Repos" />\n    <img src="${badgeUrl(`${data.totalStars} Stars`, "7c3aed")}" alt="Stars" />\n  </p>\n</div>\n\n## About\n\n| Profile | Details |\n| :--- | :--- |\n| **Role** | ${role} |\n| **Focus** | ${bio} |\n| **Primary Stack** | ${langs.join(", ")} |\n\n## Featured projects\n\n| Project | Summary | Stack | Stars |\n| :--- | :--- | :---: | :---: |\n${projRows}\n\n## Skills\n\n${renderTechBadgesMarkdown(stack)}\n\n## Contact\n\n[GitHub](https://github.com/${username}) · [GitStore](${siteBase}/developer.html?u=${encodeURIComponent(username)})`;
    }

    if (templateId === "plain-terminal") {
      const bars = langs.slice(0, 4).map((l, idx) => {
        const pct = Math.max(15, 85 - idx * 20);
        const filled = Math.round(pct / 10);
        return `${l.padEnd(14, " ")} ${"█".repeat(filled)}${"░".repeat(10 - filled)} ${pct}%`;
      }).join("\n");
      const projRows = repos.slice(0, 4).map((r) => `| \`${r.name}\` | ${r.description} | ★ ${r.stars} |`).join("\n");
      return `### \`~ $ whoami\`\n\n\`\`\`text\nNAME     ${name} (@${username})\nROLE     ${role}\nBIO      ${bio}\n\`\`\`\n\n### \`~ $ ls projects --sort=stars\`\n\n| Repository | Description | Stars |\n| :--- | :--- | :---: |\n${projRows}\n\n### \`~ $ cat stack.txt\`\n\n\`\`\`text\n${bars}\n\`\`\`\n\n### \`~ $ stats\`\n\n\`\`\`text\nREPOS: ${data.publicRepos}   STARS: ${data.totalStars}   FOLLOWERS: ${data.followers}\n\`\`\`\n\n### \`~ $ contact\`\n\n[GitHub](https://github.com/${username}) · [GitStore](${siteBase}/developer.html?u=${encodeURIComponent(username)})`;
    }

    if (templateId === "founder-indie") {
      const cells = repos.slice(0, 4).map((r) =>
        `    <td width="50%"><strong><a href="${r.url}">${r.name}</a></strong><br/><sub>${r.description}</sub><br/><code>${r.language} · ★ ${r.stars}</code></td>`
      );
      const rows = [];
      for (let i = 0; i < cells.length; i += 2) {
        rows.push(`  <tr>\n${cells[i]}\n${cells[i + 1] || "    <td></td>"}\n  </tr>`);
      }
      return `## Building in public\n\n# ${name}\n> ${role}\n\n## The current loop\n\n> ${bio}\n\n## Products and proof\n\n<table>\n${rows.join("\n")}\n</table>\n\n## Momentum\n\n| Public Repos | Total Stars | Followers |\n| :---: | :---: | :---: |\n| **${data.publicRepos}** | **${data.totalStars}** | **${data.followers}** |\n\n## Start a conversation\n\n[GitHub](https://github.com/${username}) · [GitStore Shelf](${siteBase}/developer.html?u=${encodeURIComponent(username)})`;
    }

    if (templateId === "devops-pipeline" || templateId === "backend-systems") {
      const heading = templateId === "devops-pipeline" ? "## Delivery pipeline" : "## Systems profile";
      const repoBullets = repos.map((r) => `- **[${r.name}](${r.url})** — \`${r.language}\` · ★ ${r.stars} — ${r.description}`).join("\n");
      return `${heading}\n\n# ${name} (\`@${username}\`)\n\n\`\`\`ini\nROLE=${role}\nPRIMARY_STACK=${langs.slice(0, 3).join(", ")}\nREPOS=${data.publicRepos}\nSTARS=${data.totalStars}\n\`\`\`\n\n> ${bio}\n\n## System signals\n\n| Repositories | Stars | Followers |\n| :---: | :---: | :---: |\n| **${data.publicRepos}** | **${data.totalStars}** | **${data.followers}** |\n\n## Shipped infrastructure & services\n\n${repoBullets}\n\n## Platform toolkit\n\n${renderTechBadgesMarkdown(stack)}`;
    }

    if (templateId === "frontend-craft") {
      const cells = repos.slice(0, 4).map((r) =>
        `    <td width="50%"><strong><a href="${r.url}">${r.name}</a></strong><br/><sub>${r.description}</sub><br/><code>${r.language} · ★ ${r.stars}</code></td>`
      );
      const rows = [];
      for (let i = 0; i < cells.length; i += 2) {
        rows.push(`  <tr>\n${cells[i]}\n${cells[i + 1] || "    <td></td>"}\n  </tr>`);
      }
      return `<p align="center">\n  <img src="${siteBase}/assets/readme-banners/pixel-dev-room.svg" alt="${name} Banner" width="100%" />\n</p>\n\n## Interface engineer\n\n**${name}** — *${role}*\n\n> ${bio}\n\n## Selected interfaces\n\n<table>\n${rows.join("\n")}\n</table>\n\n## Frontend toolkit\n\n${renderTechBadgesMarkdown(stack)}`;
    }

    if (templateId === "data-lab") {
      const expBullets = repos.map((r) => `- **[${r.name}](${r.url})** (\`${r.language}\` · ★ ${r.stars}) — ${r.description}`).join("\n");
      return `## Data lab notebook\n\n# ${name}\n**${role}**\n\n<details open>\n<summary><code>profile.manifest</code></summary>\n\n\`\`\`yaml\nhandle: "@${username}"\nrepos: ${data.publicRepos}\nstars: ${data.totalStars}\nfollowers: ${data.followers}\nlanguages: [${langs.join(", ")}]\n\`\`\`\n\n</details>\n\n## Experiments\n\n${expBullets}\n\n## Methods & tools\n\n${renderTechBadgesMarkdown(stack)}`;
    }

    for (const blk of activeBlocks) {
      if (blk.id === "hero") {
        const bannerHtml = BANNER_TEMPLATE_IDS.has(templateId)
          ? `<p align="center">\n  <img src="${siteBase}/assets/readme-banners/${templateId}.svg" alt="${name} Banner" width="100%" />\n</p>\n\n`
          : "";

        if (templateId === "ascii-portrait") {
          sections.push(
`${bannerHtml}\`\`\`text
  ╔══════════════════════════════════════════════════════════╗
  ║  ${name.toUpperCase()} (@${username})
  ║  ${role}
  ╚══════════════════════════════════════════════════════════╝
\`\`\`

${bio}`
          );
        } else if (isTerminal) {
          sections.push(
`${bannerHtml}\`\`\`bash
$ whoami
${name} (@${username}) — ${role}
$ cat bio.txt
${bio}
\`\`\``
          );
        } else if (isCentered) {
          sections.push(
`${bannerHtml}<div align="center">
  <img src="${data.avatarUrl}" alt="${name}" width="84" height="84" />
  <h1>Hey, I'm ${name} 👋</h1>
  <p><strong>${role}</strong></p>
  <p>${bio}</p>
  <p>
    <img src="${badgeUrl(`@${username}`, "00ff66", "github", "white")}" alt="GitHub" />
    <img src="${badgeUrl(`${data.publicRepos} Repos`, "05d9e8")}" alt="Repos" />
    <img src="${badgeUrl(`${data.followers} Followers`, "ff2a6d")}" alt="Followers" />
  </p>
</div>`
          );
        } else {
          sections.push(`# ${name} (\`@${username}\`)\n\n**${role}**\n\n${bio}`);
        }
      }

      if (blk.id === "gitstore") {
        const apps = data.gitstoreApps || [];
        if (apps.length > 0) {
          const cards = apps.slice(0, 4).map((a) =>
            `| **[${a.displayName}](${siteBase}/product.html?id=${encodeURIComponent(a.id)})** | ${a.category} | \`${a.version || "latest"}\` | [![Verified on GitStore](${siteBase}/data/badges/${encodeURIComponent(a.id)}.svg)](${siteBase}/product.html?id=${encodeURIComponent(a.id)}) |`
          ).join("\n");
          sections.push(
`## 📦 My Releases on GitStore

| App / Repo | Category | Version | GitStore Badge |
| :--- | :--- | :--- | :--- |
${cards}`
          );
        } else {
          sections.push(
`## 📦 Software & Releases

Explore my open-source releases and tools on **[GitStore](${siteBase}/developer.html?u=${encodeURIComponent(username)})**.`
          );
        }
      }

      if (blk.id === "stats") {
        sections.push(
`## 📊 GitHub Snapshot

| Public Repositories | Followers | Total Stars (Top Repos) | Primary Stack |
| :---: | :---: | :---: | :---: |
| **${data.publicRepos}** | **${data.followers}** | **${data.totalStars}** | ${(data.languages || []).slice(0, 3).join(", ") || "Polyglot"} |`
        );
      }

      if (blk.id === "projects") {
        const repos = data.repos || [];
        if (repos.length > 0) {
          if (["bento-showcase", "obsidian-showcase", "code-pet", "aquarium-tank", "commit-metro", "project-map", "blueprint-cad"].includes(templateId)) {
            const prefix = templateId === "code-pet" ? "TOY" : templateId === "aquarium-tank" ? "SPECIMEN" : templateId === "commit-metro" ? "STATION" : templateId === "blueprint-cad" ? "DWG" : "REPO";
            const cells = repos.slice(0, 4).map((r, idx) =>
              `    <td width="50%"><sub>${prefix} 0${idx + 1}</sub><br /><strong><a href="${r.url}">${r.name}</a></strong><br /><sub>${r.description}</sub><br /><code>${r.language} · ★ ${r.stars}</code></td>`
            );
            const rows = [];
            for (let i = 0; i < cells.length; i += 2) {
              rows.push(`  <tr>\n${cells[i]}\n${cells[i + 1] || "    <td></td>"}\n  </tr>`);
            }
            sections.push(`## 🚀 Featured Repositories\n\n<table>\n${rows.join("\n")}\n</table>`);
          } else {
            const lines = repos.map((r) => `- **[${r.name}](${r.url})** (\`${r.language}\` · ★ ${r.stars}) — ${r.description}`).join("\n");
            sections.push(`## 🚀 Featured Repositories\n\n${lines}`);
          }
        }
      }

      if (blk.id === "stack") {
        const badges = renderTechBadgesMarkdown(stack);
        if (badges) sections.push(`## 🛠️ Tech Stack\n\n${badges}`);
      }

      if (blk.id === "diagram") {
        const mmd = custom.mermaid || `flowchart LR\n  Idea[Idea] --> Code[GitHub Repo]\n  Code --> Release[GitHub Actions]\n  Release --> Store[GitStore Storefront]`;
        sections.push(`## 🧩 How I Ship\n\n\`\`\`mermaid\n${mmd}\n\`\`\``);
      }

      if (blk.id === "socials") {
        const links = [
          `[GitHub](https://github.com/${encodeURIComponent(username)})`,
          `[GitStore Shelf](${siteBase}/developer.html?u=${encodeURIComponent(username)})`
        ];
        if (custom.website || data.blog) links.push(`[Website](${custom.website || data.blog})`);
        if (custom.twitter) links.push(`[X / Twitter](https://x.com/${encodeURIComponent(custom.twitter.replace(/^@/, ""))})`);
        if (custom.linkedin) links.push(`[LinkedIn](${custom.linkedin})`);
        if (custom.email) links.push(`[Email](mailto:${custom.email})`);
        sections.push(`## 📫 Connect\n\n${links.join(" · ")}`);
      }
    }
    return sections.join("\n\n---\n\n");
  }

  // Project / Repo README Mode
  const owner = data.owner || "Rohitpvt";
  const repo = data.repo || "GitStore";
  const title = custom.displayName || data.displayName || repo;
  const tagline = custom.bio || data.tagline || "Built with clean code and shipped on GitHub.";
  const installCmd = custom.installCmd || (templateId === "ai-agent-skill"
    ? `git clone https://github.com/${owner}/${repo}.git ~/.agents/skills/${repo.toLowerCase()}`
    : `git clone https://github.com/${owner}/${repo}.git && cd ${repo}`);
  const stack = custom.stack || data.language || "JavaScript, HTML, CSS";

  for (const blk of activeBlocks) {
    if (blk.id === "hero") {
      const storeBadge = data.gitstoreId
        ? `<a href="${siteBase}/product.html?id=${encodeURIComponent(data.gitstoreId)}"><img src="${siteBase}/data/badges/${encodeURIComponent(data.gitstoreId)}.svg" alt="Verified on GitStore" /></a>`
        : "";
      if (isCentered) {
        sections.push(
`<div align="center">
  <h1>${title}</h1>
  <p><strong>${tagline}</strong></p>
  <p>
    <img src="https://img.shields.io/github/stars/${owner}/${repo}?style=for-the-badge&color=00ff66&labelColor=0a0a0d" alt="Stars" />
    <img src="https://img.shields.io/badge/LICENSE-${encodeURIComponent(data.license || "MIT")}-05d9e8?style=for-the-badge&labelColor=0a0a0d" alt="License" />
    ${storeBadge}
  </p>
</div>`
        );
      } else {
        sections.push(`# ${title}\n\n> ${tagline}`);
      }
    }

    if (blk.id === "features") {
      const features = (custom.features || "Zero-config setup\nClean modular architecture\nVerified GitHub Release distribution")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `- **${l}**`)
        .join("\n");
      sections.push(`## ✨ Key Features\n\n${features}`);
    }

    if (blk.id === "install") {
      sections.push(`## ⚡ Quick Start\n\n\`\`\`bash\n${installCmd}\n\`\`\``);
    }

    if (blk.id === "diagram") {
      const mmd = custom.mermaid || `flowchart LR\n  Input[User Input] --> Core[${title}]\n  Core --> Output[Verified Output]`;
      sections.push(`## 🏗️ Architecture\n\n\`\`\`mermaid\n${mmd}\n\`\`\``);
    }

    if (blk.id === "structure") {
      const badges = renderTechBadgesMarkdown(stack);
      sections.push(`## 🛠️ Built With\n\n${badges || `\`${data.language || "Code"}\``}`);
    }

    if (blk.id === "contributing") {
      sections.push(
`## 🤝 Contributing & License

Contributions, issues, and feature requests are welcome via [GitHub Issues](https://github.com/${owner}/${repo}/issues).

Licensed under **${data.license || "MIT"}** · Created by [@${owner}](https://github.com/${owner}).`
      );
    }
  }

  return sections.join("\n\n---\n\n");
}
