// GitStore README Builder — 100% Free Templates, Zero-Server Markdown + Mermaid + SVG Badges

export const README_TEMPLATES = [
  {
    id: "obsidian-cyber",
    name: "Obsidian Cyber",
    mode: "both",
    tag: "Visual",
    desc: "Centered hero, for-the-badge pills, GitStore showcase & structured sections."
  },
  {
    id: "gitstore-creator",
    name: "GitStore Creator",
    mode: "profile",
    tag: "Storefront",
    desc: "Highlights your live GitStore apps with self-hosted Verified SVG badges."
  },
  {
    id: "minimal-terminal",
    name: "Minimal Terminal",
    mode: "both",
    tag: "Minimal",
    desc: "Clean monospace aesthetic with crisp bulleted specs and zero clutter."
  },
  {
    id: "bento-showcase",
    name: "Bento Showcase",
    mode: "both",
    tag: "Visual",
    desc: "Two-column HTML table grid for featured projects, stats & stack."
  },
  {
    id: "recruiter-clean",
    name: "Recruiter Clean",
    mode: "profile",
    tag: "Hiring",
    desc: "Impact summary, skills matrix, top repositories & contact links."
  },
  {
    id: "oss-maintainer",
    name: "OSS Maintainer",
    mode: "project",
    tag: "Technical",
    desc: "Release badges, installation tabs, Mermaid architecture & project tree."
  },
  {
    id: "ai-agent-skill",
    name: "AI Skill / MCP",
    mode: "project",
    tag: "AI & MCP",
    desc: "Built for SKILL.md, .mcpb & LLM tools with npx/MCP config snippets."
  },
  {
    id: "launch-spotlight",
    name: "Launch Spotlight",
    mode: "project",
    tag: "Visual",
    desc: "Hero banner, feature breakdown, quick-start guide & contributor credits."
  }
];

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

export function generateReadmeMarkdown(state) {
  const { mode, templateId, data, custom, blocks } = state;
  const activeBlocks = (blocks || []).filter((b) => b.enabled);
  const isCentered = ["obsidian-cyber", "gitstore-creator", "bento-showcase", "launch-spotlight"].includes(templateId);
  const isTerminal = templateId === "minimal-terminal";
  const siteBase = "https://rohitpvt.github.io/GitStore";

  const sections = [];

  if (mode === "profile") {
    const username = data.username || "developer";
    const name = custom.displayName || data.name || username;
    const role = custom.role || "Full-Stack Developer & Open Source Builder";
    const bio = custom.bio || data.bio || "";
    const stack = custom.stack || (data.languages || []).join(", ");

    for (const blk of activeBlocks) {
      if (blk.id === "hero") {
        if (isCentered) {
          sections.push(
`<div align="center">
  <img src="${data.avatarUrl}" alt="${name}" width="88" height="88" />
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
        } else if (isTerminal) {
          sections.push(
`\`\`\`bash
$ whoami
${name} (@${username}) — ${role}
$ cat bio.txt
${bio}
\`\`\``
          );
        } else {
          sections.push(
`# ${name} (\`@${username}\`)

**${role}**

${bio}`
          );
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
          if (templateId === "bento-showcase") {
            const cells = repos.slice(0, 4).map((r) =>
              `    <td width="50%"><strong><a href="${r.url}">${r.name}</a></strong><br /><sub>${r.description}</sub><br /><code>${r.language} · ★ ${r.stars}</code></td>`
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
        if (badges) {
          sections.push(`## 🛠️ Tech Stack\n\n${badges}`);
        }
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
      sections.push(
`## ⚡ Quick Start

\`\`\`bash
${installCmd}
\`\`\``
      );
    }

    if (blk.id === "diagram") {
      const mmd = custom.mermaid || `flowchart LR\n  Input[User Input] --> Core[${title}]\n  Core --> Output[Verified Output]`;
      sections.push(`## 🏗️ Architecture\n\n\`\`\`mermaid\n${mmd}\n\`\`\``);
    }

    if (blk.id === "structure") {
      const badges = renderTechBadgesMarkdown(stack);
      sections.push(
`## 🛠️ Built With

${badges || `\`${data.language || "Code"}\``}`
      );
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
