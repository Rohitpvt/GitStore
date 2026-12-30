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

let templatesInFlight = null;

export async function loadReadmeTemplates() {
  const cacheKey = "gitstore_cache_v1:readme-templates";
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.data) && parsed.data.length > 0 && Date.now() - parsed.ts < 30 * 60 * 1000) {
        return parsed.data;
      }
    }
  } catch {}

  if (!templatesInFlight) {
    templatesInFlight = fetch("./data/readme-templates.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (Array.isArray(json?.templates) && json.templates.length > 0) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: json.templates }));
          } catch {}
          return json.templates;
        }
        return FALLBACK_TEMPLATES;
      })
      .catch(() => FALLBACK_TEMPLATES)
      .finally(() => {
        templatesInFlight = null;
      });
  }
  return templatesInFlight;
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
  "blueprint-cad",
  "solar-system",
  "holo-card",
  "mixtape-cassette",
  "stock-ticker",
  "industrial-synth",
  "solder-mask-pcb",
  "signal-run",
  "pixel-rpg-hud",
  "ops-console",
  "activity-spline"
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

const TEMPLATE_THEMES = {
  "obsidian-showcase": {
    footer: "divider-pulse",
    colors: ["00ff66", "05d9e8", "ff2a6d"],
    heroStyle: "card",
    eyebrow: "OBSIDIAN_SHOWCASE // VERIFIED",
    prefix: "REPO",
    headings: { gitstore: "📦 GitStore Releases", stats: "📊 Live Telemetry", projects: "🚀 Featured Repositories", stack: "🛠️ Tech Stack", diagram: "🧩 How I Ship", socials: "📫 Connect" }
  },
  "contribution-skyline": {
    footer: "divider-pulse",
    colors: ["10b981", "38bdf8", "a855f7"],
    heroStyle: "card",
    eyebrow: "CONTRIBUTION_SKYLINE // 3D_YEAR",
    prefix: "TOWER",
    headings: { gitstore: "🏙️ GitStore Towers", stats: "📈 Skyline Metrics", projects: "🏗️ Flagship Builds", stack: "🧰 Skyline Stack", diagram: "🗺️ Build Pipeline", socials: "🌐 City Directory" }
  },
  "pixel-dev-room": {
    footer: "divider-arcade",
    colors: ["38bdf8", "a855f7", "34d399"],
    heroStyle: "hardware",
    eyebrow: "PIXEL_STUDIO // DESK_SESSION",
    prefix: "SLOT",
    headings: { gitstore: "💾 Cartridge Releases", stats: "🕹️ Studio HUD", projects: "🖥️ Desk Projects", stack: "📚 Bookshelf Stack", diagram: "⚡ Workflow Loop", socials: "📡 Studio Links" }
  },
  "code-pet": {
    footer: "divider-arcade",
    colors: ["38bdf8", "10b981", "a855f7"],
    heroStyle: "marine",
    eyebrow: "🐾 PET_OWNER // STREAK_COMPANION",
    prefix: "TOY",
    headings: { gitstore: "🎁 Pet Treats on GitStore", stats: "⚡ Companion Vitals", projects: "🧸 Toy Box (Top Repos)", stack: "🧪 Food & Stack", diagram: "🔄 Care Routine", socials: "💬 Say Hi" }
  },
  "aquarium-tank": {
    footer: "footer-aquarium",
    colors: ["0ea5e9", "f59e0b", "10b981"],
    heroStyle: "marine",
    eyebrow: "🐠 TANK_KEEPER // LIVING_AQUARIUM",
    prefix: "SPECIMEN",
    headings: { gitstore: "🐚 Reef Releases", stats: "🌊 Tank Water Quality", projects: "🐟 Tank Specimens", stack: "🪸 Coral Stack", diagram: "💧 Ecosystem Flow", socials: "⚓ Harbor Links" }
  },
  "commit-metro": {
    footer: "footer-metro",
    colors: ["3b82f6", "eab308", "10b981"],
    heroStyle: "hardware",
    eyebrow: "🚇 CENTRAL_INTERCHANGE // TRANSIT_MAP",
    prefix: "STATION",
    headings: { gitstore: "🎫 Express Passes (GitStore)", stats: "🚉 Ridership Metrics", projects: "🚆 Line Stations", stack: "🛤️ Rail Lines", diagram: "🗺️ Route Map", socials: "📢 Announcements" }
  },
  "project-map": {
    footer: "footer-solar",
    colors: ["f97316", "38bdf8", "10b981"],
    heroStyle: "card",
    eyebrow: "◆ THE_CARTOGRAPHER // ATLAS",
    prefix: "NODE",
    headings: { gitstore: "🧭 Charted Releases", stats: "🔭 Observatory Metrics", projects: "🌌 Up Close (Constellations)", stack: "📐 Mapping Tools", diagram: "🗺️ Navigation Path", socials: "✉️ Coordinates" }
  },
  "blueprint-cad": {
    footer: "footer-pcb",
    colors: ["0284c7", "38bdf8", "0f172a"],
    heroStyle: "hardware",
    eyebrow: "DWG NO. GH-SPEC // REV 2026",
    prefix: "DWG",
    headings: { gitstore: "📐 SEC. A-A // GITSTORE_RELEASES", stats: "📏 SEC. B-B // SPECIFICATIONS", projects: "🗂️ SEC. C-C // PROJECT_SHEETS", stack: "🔧 BILL_OF_MATERIALS", diagram: "🏗️ SYSTEM_SCHEMATIC", socials: "📋 TITLE_BLOCK_LINKS" }
  },
  "solar-system": {
    footer: "footer-solar",
    colors: ["f59e0b", "3b82f6", "a855f7"],
    heroStyle: "marine",
    eyebrow: "☀️ CORE_STAR // ORBITAL_SYSTEM",
    prefix: "PLANET",
    headings: { gitstore: "🛰️ Deep Space Probes (GitStore)", stats: "🪐 Orbital Telemetry", projects: "🌌 Planetary Repos", stack: "✨ Spectral Elements", diagram: "🚀 Launch Trajectory", socials: "📡 Subspace Comms" }
  },
  "holo-card": {
    footer: "footer-holo",
    colors: ["a855f7", "00f0ff", "fde047"],
    heroStyle: "collector",
    eyebrow: "★ LEGENDARY_FOIL // EDITION #001",
    prefix: "CARD",
    headings: { gitstore: "🏆 Mythic Drops (GitStore)", stats: "💎 Card Power Stats", projects: "🃏 Foil Collection", stack: "⚡ Element Affinities", diagram: "🔮 Evolution Tree", socials: "🤝 Trade & Connect" }
  },
  "mixtape-cassette": {
    footer: "footer-synth",
    colors: ["f97316", "38bdf8", "a855f7"],
    heroStyle: "hardware",
    eyebrow: "🎧 SIDE_A // LINER_NOTES",
    prefix: "TRACK",
    headings: { gitstore: "💿 Bonus Tracks (GitStore)", stats: "🎚️ Studio Equalizer", projects: "🎵 Side A Tracklist", stack: "🎸 Gear & Instruments", diagram: "🎛️ Signal Routing", socials: "📻 Booking & Links" }
  },
  "stock-ticker": {
    footer: "footer-ticker",
    colors: ["10b981", "38bdf8", "eab308"],
    heroStyle: "hardware",
    eyebrow: "🏛️ COMPANY_PROFILE // $GITHUB_INDEX",
    prefix: "HOLDING",
    headings: { gitstore: "📈 Listed Assets (GitStore)", stats: "💹 Market Fundamentals", projects: "💼 Core Holdings", stack: "🏦 Sector Allocation", diagram: "📊 Revenue Pipeline", socials: "🔔 Investor Relations" }
  },
  "industrial-synth": {
    footer: "footer-synth",
    colors: ["f97316", "38bdf8", "10b981"],
    heroStyle: "hardware",
    eyebrow: "OP-DEV // FIELD SYNTH · MODULE 07",
    prefix: "MOD",
    headings: { gitstore: "🔊 Sound Packs (GitStore)", stats: "🎛️ CH.01-04 // TELEMETRY", projects: "🎹 Patch Modules", stack: "🔌 Signal Chain", diagram: "〰️ Modulation Matrix", socials: "📡 Patch Out" }
  },
  "solder-mask-pcb": {
    footer: "footer-pcb",
    colors: ["d4af37", "10b981", "059669"],
    heroStyle: "hardware",
    eyebrow: "SILKSCREEN // U1_SOC · 3.3V",
    prefix: "CHIP",
    headings: { gitstore: "🔋 Firmware Drops (GitStore)", stats: "📌 PINOUT // TELEMETRY", projects: "🔲 BUS_01 // IC_MODULES", stack: "⚡ Copper Traces", diagram: "🔌 Schematic Flow", socials: "📟 Serial UART" }
  },
  "signal-run": {
    footer: "footer-rpg",
    colors: ["00ff66", "38bdf8", "fde047"],
    heroStyle: "rpg",
    eyebrow: "🚀 PILOT_PROFILE // HI-SCORE_RUN",
    prefix: "MISSION",
    headings: { gitstore: "🛸 Supply Drops (GitStore)", stats: "👾 Arcade Scoreboard", projects: "🎯 Active Missions", stack: "⚡ Ship Power-Ups", diagram: "🗺️ Sector Map", socials: "📻 Comms Channel" }
  },
  "pixel-rpg-hud": {
    footer: "footer-rpg",
    colors: ["eab308", "3b82f6", "10b981"],
    heroStyle: "rpg",
    eyebrow: "⚔️ CLASS: ARCHITECT · LVL 99",
    prefix: "QUEST",
    headings: { gitstore: "🏆 Legendary Loot (GitStore)", stats: "🛡️ Character Attributes", projects: "📜 Active Quest Log", stack: "🎒 Equipped Inventory", diagram: "🗺️ Dungeon Map", socials: "🏰 Guild Hall" }
  },
  "ops-console": {
    footer: "footer-pcb",
    colors: ["10b981", "38bdf8", "6366f1"],
    heroStyle: "hardware",
    eyebrow: "🟢 ALL SYSTEMS OPERATIONAL // 99.98%",
    prefix: "SERVICE",
    headings: { gitstore: "📦 Production Artifacts", stats: "📊 Uptime & SLAs", projects: "🛰️ Deployed Services", stack: "⚙️ Runtime Infrastructure", diagram: "🔄 Incident & CI Flow", socials: "📟 On-Call & Contact" }
  },
  "activity-spline": {
    footer: "footer-ticker",
    colors: ["00f0ff", "3b82f6", "10b981"],
    heroStyle: "card",
    eyebrow: "📈 VELOCITY_CURVE // 90-DAY_PEAK",
    prefix: "MILESTONE",
    headings: { gitstore: "🚀 Shipped Releases", stats: "📉 Velocity Metrics", projects: "⚡ High-Impact Repos", stack: "🛠️ Core Stack", diagram: "📐 Delivery Curve", socials: "🔗 Connect" }
  },
  "signal-pulse": {
    footer: "divider-pulse",
    colors: ["00ff66", "05d9e8", "a855f7"],
    heroStyle: "card",
    eyebrow: "📡 LIVE_SIGNAL // SHIPPING",
    prefix: "PULSE",
    headings: { gitstore: "📦 GitStore Signals", stats: "📊 Signal Strength", projects: "⚡ Active Repositories", stack: "🛠️ Signal Stack", diagram: "🌊 Data Flow", socials: "📡 Open Channel" }
  }
};

function renderThemedFooter(theme, siteBase) {
  if (theme?.footer) {
    return `<p align="center">\n  <img src="${siteBase}/assets/readme-banners/${theme.footer}.svg" alt="footer" width="100%" />\n</p>`;
  }
  return "";
}

function renderProfileHero(templateId, theme, data, custom, bannerHtml, siteBase) {
  const username = data.username || "developer";
  const name = custom.displayName || data.name || username;
  const role = custom.role || "Full-Stack Developer & Open Source Builder";
  const bio = custom.bio || data.bio || "";
  const [c1, c2, c3] = theme?.colors || ["00ff66", "05d9e8", "ff2a6d"];
  const eyebrow = theme?.eyebrow || "DEVELOPER_PROFILE";

  if (templateId === "ascii-portrait") {
    return `${bannerHtml}\`\`\`text
  ╔══════════════════════════════════════════════════════════╗
  ║  ${name.toUpperCase()} (@${username})
  ║  ${role}
  ╚══════════════════════════════════════════════════════════╝
\`\`\`

${bio}`;
  }

  if (templateId === "matrix-commit-grid") {
    return `${bannerHtml}\`\`\`bash
$ whoami
${name} (@${username}) — ${role}
$ cat bio.txt
${bio}
\`\`\``;
  }

  if (theme?.heroStyle === "hardware") {
    return `${bannerHtml}<table>
  <tr>
    <td width="72%" valign="top">
      <sub><code>${eyebrow}</code></sub>
      <h2>${name} (<code>@${username}</code>)</h2>
      <p><strong>${role}</strong></p>
      <p>${bio}</p>
      <p>
        <img src="${badgeUrl(`@${username}`, c1, "github", "white")}" alt="GitHub" />
        <img src="${badgeUrl(`${data.publicRepos} REPOS`, c2)}" alt="Repos" />
        <img src="${badgeUrl(`${data.totalStars} STARS`, c3)}" alt="Stars" />
      </p>
    </td>
    <td width="28%" align="center" valign="middle">
      <img src="${data.avatarUrl}" alt="${name}" width="110" height="110" /><br/>
      <sub><code>STATUS: ONLINE</code></sub>
    </td>
  </tr>
</table>`;
  }

  if (theme?.heroStyle === "rpg" || theme?.heroStyle === "collector") {
    return `${bannerHtml}<table>
  <tr>
    <td width="26%" align="center" valign="middle">
      <img src="${data.avatarUrl}" alt="${name}" width="108" height="108" /><br/>
      <sub><strong>${eyebrow}</strong></sub>
    </td>
    <td width="74%" valign="top">
      <h2>${name} · <code>@${username}</code></h2>
      <p><strong>${role}</strong></p>
      <blockquote>${bio}</blockquote>
      <p>
        <img src="${badgeUrl(`LVL ${Math.max(10, data.publicRepos)}`, c1)}" alt="Level" />
        <img src="${badgeUrl(`XP ${data.totalStars}`, c2)}" alt="XP" />
        <img src="${badgeUrl(`ALLY ${data.followers}`, c3)}" alt="Followers" />
      </p>
    </td>
  </tr>
</table>`;
  }

  if (theme?.heroStyle === "marine") {
    return `${bannerHtml}<div align="center">
  <sub><code>${eyebrow}</code></sub>
  <h2>${name} · <code>@${username}</code></h2>
  <p><strong>${role}</strong></p>
  <p>${bio}</p>
  <p>
    <img src="${badgeUrl(`@${username}`, c1, "github", "white")}" alt="GitHub" />
    <img src="${badgeUrl(`${data.publicRepos} REPOS`, c2)}" alt="Repos" />
    <img src="${badgeUrl(`${data.followers} FOLLOWERS`, c3)}" alt="Followers" />
  </p>
</div>`;
  }

  if (["obsidian-showcase", "contribution-skyline", "gitstore-creator", "launch-spotlight", "project-map", "activity-spline", "signal-pulse"].includes(templateId)) {
    return `${bannerHtml}<div align="center">
  <sub><code>${eyebrow}</code></sub><br/>
  <img src="${data.avatarUrl}" alt="${name}" width="84" height="84" />
  <h1>${name}</h1>
  <p><strong>${role}</strong></p>
  <p>${bio}</p>
  <p>
    <img src="${badgeUrl(`@${username}`, c1, "github", "white")}" alt="GitHub" />
    <img src="${badgeUrl(`${data.publicRepos} Repos`, c2)}" alt="Repos" />
    <img src="${badgeUrl(`${data.followers} Followers`, c3)}" alt="Followers" />
  </p>
</div>`;
  }

  return `# ${name} (\`@${username}\`)\n\n**${role}**\n\n${bio}`;
}

function renderThemedStats(templateId, theme, data) {
  const langs = (data.languages || []).slice(0, 3).join(" · ") || "Polyglot";
  const [c1, c2, c3] = theme?.colors || ["00ff66", "05d9e8", "ff2a6d"];
  const h = theme?.headings?.stats || "📊 GitHub Snapshot";

  if (templateId === "industrial-synth") {
    return `## ${h}\n\n\`\`\`ini\n[CH.01_REPOS]     = ${data.publicRepos}\n[CH.02_STARS]     = ${data.totalStars}\n[CH.03_FOLLOWERS] = ${data.followers}\n[CH.04_OSC_WAVE]  = ${langs}\n\`\`\``;
  }
  if (templateId === "solder-mask-pcb") {
    return `## ${h}\n\n\`\`\`text\nPIN_01 [VCC] : ${String(data.publicRepos).padEnd(4)} REPOS   |   PIN_02 [CLK] : ${String(data.totalStars).padEnd(4)} STARS\nPIN_03 [BUS] : ${String(data.followers).padEnd(4)} ALLY    |   PIN_04 [IO]  : ${langs}\n\`\`\``;
  }
  if (templateId === "ops-console") {
    return `## ${h}\n\n\`\`\`text\n● REPOSITORIES    [OPERATIONAL]   ${data.publicRepos} active services\n● STAR_VELOCITY   [OPERATIONAL]   ${data.totalStars} total stars\n● COMMUNITY_SLAs  [OPERATIONAL]   ${data.followers} subscribers\n● RUNTIME_STACK   [OPERATIONAL]   ${langs}\n\`\`\``;
  }
  if (templateId === "stock-ticker") {
    return `## ${h}\n\n\`\`\`text\n$INDEX: @${(data.username || "DEV").toUpperCase()}  |  SHARES (REPOS): ${data.publicRepos}  |  VALUATION (STARS): ${data.totalStars}  |  HOLDERS: ${data.followers}  ▲ BULLISH\n\`\`\``;
  }
  if (templateId === "mixtape-cassette") {
    return `## ${h}\n\n\`\`\`text\nSIDE_A: ${data.publicRepos} TRACKS   ·   PLAYS: ${data.totalStars} ★   ·   LISTENERS: ${data.followers}   ·   EQ: ▂▃▅▆█▆▅▃▂\n\`\`\``;
  }
  if (templateId === "pixel-rpg-hud" || templateId === "signal-run") {
    return `## ${h}\n\n\`\`\`text\nHP  [██████████] 100%   |   QUESTS (REPOS): ${data.publicRepos}\nXP  [████████░░] ${data.totalStars} ★   |   PARTY (FOLLOWERS): ${data.followers}\nCLASS_SKILLS: ${langs}\n\`\`\``;
  }
  if (templateId === "blueprint-cad" || templateId === "commit-metro") {
    return `## ${h}\n\n\`\`\`text\nSPEC_SHEET // REPOS: ${data.publicRepos}  ·  STARS: ${data.totalStars}  ·  FOLLOWERS: ${data.followers}  ·  LINES: ${langs}\n\`\`\``;
  }
  if (["aquarium-tank", "code-pet", "solar-system", "holo-card"].includes(templateId)) {
    return `## ${h}\n\n<p align="center">\n  <img src="${badgeUrl(`REPOS · ${data.publicRepos}`, c1)}" alt="Repos" />\n  <img src="${badgeUrl(`STARS · ${data.totalStars}`, c2)}" alt="Stars" />\n  <img src="${badgeUrl(`FOLLOWERS · ${data.followers}`, c3)}" alt="Followers" />\n  <img src="${badgeUrl(langs, "1e293b")}" alt="Stack" />\n</p>`;
  }

  return `## ${h}\n\n| Public Repositories | Followers | Total Stars (Top Repos) | Primary Stack |\n| :---: | :---: | :---: | :---: |\n| **${data.publicRepos}** | **${data.followers}** | **${data.totalStars}** | ${langs} |`;
}

function renderThemedProjects(templateId, theme, repos) {
  if (!repos.length) return "";
  const h = theme?.headings?.projects || "🚀 Featured Repositories";
  const top = repos.slice(0, 4);

  if (templateId === "mixtape-cassette") {
    const tracks = top.map((r, i) => `0${i + 1}. **[${r.name}](${r.url})** — *${r.description}* \`[${r.language} · ★ ${r.stars}]\``).join("\n");
    return `## ${h}\n\n${tracks}`;
  }
  if (templateId === "stock-ticker") {
    const rows = top.map((r) => `| \`$${r.name.toUpperCase()}\` | ${r.description} | \`${r.language}\` | **★ ${r.stars}** ▲ |`).join("\n");
    return `## ${h}\n\n| Ticker | Asset Description | Sector | Performance |\n| :--- | :--- | :---: | :---: |\n${rows}`;
  }
  if (templateId === "ops-console") {
    const rows = top.map((r) => `| **[${r.name}](${r.url})** | ![OPERATIONAL](https://img.shields.io/badge/STATUS-OPERATIONAL-10b981?style=flat-square) | \`${r.language}\` | ★ ${r.stars} |`).join("\n");
    return `## ${h}\n\n| Service | Health | Runtime | Stars |\n| :--- | :---: | :---: | :---: |\n${rows}`;
  }
  if (templateId === "pixel-rpg-hud" || templateId === "signal-run") {
    const quests = top.map((r, i) => `- **[QUEST 0${i + 1}: ${r.name}](${r.url})** \`[ACTIVE]\` — ${r.description} *(Reward: ★ ${r.stars} · ${r.language})*`).join("\n");
    return `## ${h}\n\n${quests}`;
  }
  if (templateId === "aquarium-tank") {
    const fish = top.map((r) => `- 🐠 **[${r.name}](${r.url})** *(Size: ★ ${r.stars} · Species: \`${r.language}\`)* — ${r.description}`).join("\n");
    return `## ${h}\n\n${fish}`;
  }
  if (templateId === "code-pet") {
    const toys = top.map((r, i) => `- 🐾 **TOY 0${i + 1} · [${r.name}](${r.url})** — ${r.description} \`(${r.language} · ★ ${r.stars})\``).join("\n");
    return `## ${h}\n\n${toys}`;
  }
  if (templateId === "solar-system") {
    const planets = top.map((r, i) => `- 🪐 **ORBIT 0${i + 1} · [${r.name}](${r.url})** — ${r.description} \`[${r.language} · ★ ${r.stars}]\``).join("\n");
    return `## ${h}\n\n${planets}`;
  }
  if (theme?.prefix) {
    const cells = top.map((r, idx) =>
      `    <td width="50%"><sub><code>${theme.prefix} 0${idx + 1}</code></sub><br /><strong><a href="${r.url}">${r.name}</a></strong><br /><sub>${r.description}</sub><br /><code>${r.language} · ★ ${r.stars}</code></td>`
    );
    const rows = [];
    for (let i = 0; i < cells.length; i += 2) {
      rows.push(`  <tr>\n${cells[i]}\n${cells[i + 1] || "    <td></td>"}\n  </tr>`);
    }
    return `## ${h}\n\n<table>\n${rows.join("\n")}\n</table>`;
  }
  const lines = repos.map((r) => `- **[${r.name}](${r.url})** (\`${r.language}\` · ★ ${r.stars}) — ${r.description}`).join("\n");
  return `## ${h}\n\n${lines}`;
}

function renderThemedSocials(templateId, theme, username, custom, data, siteBase) {
  const h = theme?.headings?.socials || "📫 Connect";
  const [c1, c2] = theme?.colors || ["00ff66", "05d9e8"];
  const ghUrl = `https://github.com/${encodeURIComponent(username)}`;
  const gsUrl = `${siteBase}/developer.html?u=${encodeURIComponent(username)}`;
  const webUrl = custom.website || data.blog;

  if (["industrial-synth", "holo-card", "pixel-rpg-hud", "signal-run", "ops-console"].includes(templateId)) {
    const btns = [
      `<a href="${ghUrl}"><img src="${badgeUrl("GITHUB", c1, "github", "white")}" alt="GitHub" /></a>`,
      `<a href="${gsUrl}"><img src="${badgeUrl("GITSTORE", c2)}" alt="GitStore" /></a>`
    ];
    if (webUrl) btns.push(`<a href="${webUrl}"><img src="${badgeUrl("WEBSITE", "1e293b")}" alt="Website" /></a>`);
    if (custom.email) btns.push(`<a href="mailto:${custom.email}"><img src="${badgeUrl("EMAIL", "334155")}" alt="Email" /></a>`);
    const signOff = templateId === "industrial-synth"
      ? "<sub><code>128 BPM · END OF SIGNAL CHAIN</code></sub>"
      : templateId === "ops-console"
      ? "<sub><code>HTTP 200 OK · ALL ENDPOINTS HEALTHY</code></sub>"
      : templateId === "pixel-rpg-hud" || templateId === "signal-run"
      ? "<sub><code>PRESS START TO COLLABORATE</code></sub>"
      : "<sub><code>COLLECTOR EDITION · VERIFIED</code></sub>";
    return `## ${h}\n\n<p align="center">\n  ${btns.join("\n  ")}\n</p>\n<p align="center">${signOff}</p>`;
  }

  if (["solder-mask-pcb", "blueprint-cad", "mixtape-cassette", "stock-ticker"].includes(templateId)) {
    const links = [`GITHUB=${ghUrl}`, `GITSTORE=${gsUrl}`];
    if (webUrl) links.push(`WEB=${webUrl}`);
    if (custom.email) links.push(`MAIL=${custom.email}`);
    const tag = templateId === "mixtape-cassette" ? "// END OF SIDE A — EJECT TAPE" : templateId === "stock-ticker" ? "// END OF TRADING SESSION" : "// END OF SCHEMATIC · REV 2026";
    return `## ${h}\n\n\`\`\`ini\n${links.join("\n")}\n\`\`\`\n\n<sub><code>${tag}</code></sub>`;
  }

  const links = [`[GitHub](${ghUrl})`, `[GitStore Shelf](${gsUrl})`];
  if (webUrl) links.push(`[Website](${webUrl})`);
  if (custom.twitter) links.push(`[X / Twitter](https://x.com/${encodeURIComponent(custom.twitter.replace(/^@/, ""))})`);
  if (custom.linkedin) links.push(`[LinkedIn](${custom.linkedin})`);
  if (custom.email) links.push(`[Email](mailto:${custom.email})`);
  return `## ${h}\n\n${links.join(" · ")}`;
}

export function generateReadmeMarkdown(state, activeTemplateObj = null) {
  if (activeTemplateObj?.markdownTemplate) {
    return renderCustomTemplate(activeTemplateObj.markdownTemplate, state);
  }

  const { mode, templateId, data, custom, blocks } = state;
  const activeBlocks = (blocks || []).filter((b) => b.enabled);
  const isCentered = ["obsidian-showcase", "contribution-skyline", "pixel-dev-room", "signal-pulse", "gitstore-creator", "launch-spotlight", "code-pet", "aquarium-tank", "commit-metro", "project-map", "everything-hub", "resume-readme", "solar-system", "holo-card", "mixtape-cassette", "stock-ticker", "industrial-synth", "solder-mask-pcb", "signal-run", "pixel-rpg-hud", "ops-console", "activity-spline"].includes(templateId);
  const siteBase = "https://rohitpvt.github.io/GitStore";
  const theme = TEMPLATE_THEMES[templateId] || null;
  const headings = theme?.headings || {
    gitstore: "📦 My Releases on GitStore",
    stats: "📊 GitHub Snapshot",
    projects: "🚀 Featured Repositories",
    stack: "🛠️ Tech Stack",
    diagram: "🧩 How I Ship",
    socials: "📫 Connect"
  };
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
      const typingLines = encodeURIComponent(langs.slice(0, 4).join(" · ") || "JavaScript · Python · TypeScript");
      const skillSlugs = langs
        .map((l) => l.toLowerCase().replace(/[^a-z0-9]/g, ""))
        .filter(Boolean)
        .slice(0, 8)
        .join(",") || "js,py,ts,html,css";
      const projBlocks = repos.slice(0, 4).map((r) => `### <a href="${r.url}">${r.name}</a>

${r.description}

<table>
<tbody>
<tr><td align="left"><b>Stack</b></td><td align="left">${r.language}</td></tr>
<tr><td align="left"><b>Stars</b></td><td align="left">${r.stars}</td></tr>
<tr><td align="left"><b>Repository</b></td><td align="left"><a href="${r.url}">${r.name}</a></td></tr>
</tbody>
</table>`).join("\n\n");

      return `<div align="center">
<img src="${siteBase}/assets/readme-banners/resume-wave.svg" width="100%" alt="${name}" />
<h1>${name}</h1>
<p><b>${role}</b></p>
<p><a href="https://github.com/DenverCoder1/readme-typing-svg"><img src="https://readme-typing-svg.demolab.com/?font=JetBrains+Mono&weight=600&size=22&duration=3000&pause=1000&color=A78BFA&center=true&vCenter=true&width=720&lines=${typingLines}" alt="Typing SVG" /></a></p>
<p>${custom.website || data.blog ? `<a href="${custom.website || data.blog}"><img src="https://img.shields.io/badge/Portfolio-Live-7c3aed?style=for-the-badge&amp;labelColor=1e1b4b&amp;logo=googlechrome&amp;logoColor=white" alt="Portfolio: Live" /></a>\n` : ""}<a href="https://github.com/${encodeURIComponent(username)}"><img src="https://img.shields.io/badge/GitHub-Follow-24292f?style=for-the-badge&amp;labelColor=1e1b4b&amp;logo=github&amp;logoColor=white" alt="GitHub: Follow" /></a></p>
<p><img src="https://komarev.com/ghpvc/?username=${encodeURIComponent(username)}&label=Profile%20views&color=7c3aed&style=flat" alt="Profile views" />
<img src="https://img.shields.io/github/followers/${encodeURIComponent(username)}?label=Followers&style=flat&color=7c3aed&labelColor=1e1b4b&logo=github" alt="GitHub followers" />
<img src="https://img.shields.io/github/stars/${encodeURIComponent(username)}?affiliations=OWNER&label=Stars&style=flat&color=7c3aed&labelColor=1e1b4b&logo=github" alt="GitHub stars" /></p>
</div>

## About

<table>
<tbody>
<tr><td align="left"><b>Core stack</b></td><td align="left">${langs.join(" · ")}</td></tr>
<tr><td align="left"><b>On GitHub</b></td><td align="left">${data.publicRepos} repositories · ${data.totalStars} stars · ${data.followers} followers</td></tr>
<tr><td align="left"><b>Focus</b></td><td align="left">${bio}</td></tr>
</tbody>
</table>

## Featured projects

${projBlocks}

## Skills

### Languages & Tools

<p><img src="https://skillicons.dev/icons?i=${skillSlugs}&theme=dark&perline=12" alt="${langs.join(", ")}" /></p>

## GitHub activity

<table>
<thead><tr><th align="right">Repositories</th><th align="right">Stars (Top Repos)</th><th align="right">Followers</th><th align="right">Primary Language</th></tr></thead>
<tbody>
<tr><td align="right">${data.publicRepos}</td><td align="right">${data.totalStars}</td><td align="right">${data.followers}</td><td align="right">${langs[0] || "JavaScript"}</td></tr>
</tbody>
</table>

## Contact

<a href="https://github.com/${encodeURIComponent(username)}">GitHub</a> &nbsp;·&nbsp; <a href="${siteBase}/developer.html?u=${encodeURIComponent(username)}">GitStore</a>${custom.website || data.blog ? ` &nbsp;·&nbsp; <a href="${custom.website || data.blog}">Website</a>` : ""}

<sub>Résumé README · generated with <a href="${siteBase}/readme-builder.html">GitStore</a></sub>`;
    }

    if (templateId === "recruiter-ready") {
      const leadRepo = repos[0];
      const restRepos = repos.slice(1, 4);
      const langCells = langs.slice(0, 5).map((l, i) => `<td width="20%" align="center"><strong>${l}</strong><br /><sub>#${i + 1} Stack</sub></td>`).join("\n");
      const restCells = restRepos.map((r) => `<td width="33%" valign="top"><h3><a href="${r.url}">${r.name}</a></h3><p>${r.description}</p><p><sub>${r.language} · ⭐ ${r.stars}</sub></p></td>`).join("\n");

      return `<div align="center">
<table width="100%">
<tr>
<td width="64%" valign="middle">
<p><sub>RECRUITER SIGNAL BRIEF · ${username}</sub></p>
<h1>${name}</h1>
<h2>${role}</h2>
<p>${bio}</p>
<p><strong>● Building and sharing work in public</strong></p>
<p><a href="https://github.com/${encodeURIComponent(username)}">GitHub</a> &nbsp;·&nbsp; <a href="${siteBase}/developer.html?u=${encodeURIComponent(username)}">GitStore</a>${custom.website || data.blog ? ` &nbsp;·&nbsp; <a href="${custom.website || data.blog}">Website</a>` : ""}</p>
</td>
<td width="36%" valign="middle" align="center">
<img src="${data.avatarUrl}" width="180" alt="${name} GitHub avatar" />
</td>
</tr>
</table>
</div>

<h2>What teams can evaluate quickly</h2>

<table width="100%">
<tr>
<td width="33%" valign="top"><h3>Role fit</h3><p>${role} · ${langs.slice(0, 3).join(" · ")}</p></td>
<td width="33%" valign="top"><h3>Public proof</h3><p>${data.publicRepos} repositories · ${data.totalStars} stars</p></td>
<td width="33%" valign="top"><h3>Momentum</h3><p>${data.followers} followers · Active open-source shipping</p></td>
</tr>
</table>

<h2>Proof at a glance</h2>

<table width="100%">
<tr>
<td width="25%" align="center"><strong>${data.publicRepos}</strong><br /><sub>Repositories</sub></td>
<td width="25%" align="center"><strong>${data.totalStars}</strong><br /><sub>Stars</sub></td>
<td width="25%" align="center"><strong>${langs[0] || "Polyglot"}</strong><br /><sub>Primary</sub></td>
<td width="25%" align="center"><strong>${data.followers}</strong><br /><sub>Followers</sub></td>
</tr>
</table>

${leadRepo ? `<h2>Selected work</h2>

<table width="100%">
<tr>
<td width="100%" valign="top">
<h3><a href="${leadRepo.url}">${leadRepo.name}</a></h3>
<p>${leadRepo.description}</p>
<p><sub>${leadRepo.language} · ⭐ ${leadRepo.stars}</sub></p>
<p><a href="${leadRepo.url}">Read the repository →</a></p>
</td>
</tr>
</table>` : ""}

${restRepos.length ? `<table width="100%">
<tr>
${restCells}
</tr>
</table>` : ""}

<h2>Technical toolkit</h2>

<table width="100%">
<tr>
${langCells}
</tr>
</table>

<hr />

<table width="100%">
<tr>
<td width="62%" valign="middle"><h2>Let’s talk about the next build</h2><p>Open to thoughtful teams, ambitious products, and useful engineering work.</p></td>
<td width="38%" valign="middle" align="right"><a href="https://github.com/${encodeURIComponent(username)}">GitHub</a><br /><a href="${siteBase}/developer.html?u=${encodeURIComponent(username)}">GitStore</a>${custom.website || data.blog ? `<br /><a href="${custom.website || data.blog}">Website</a>` : ""}</td>
</tr>
</table>

<p align="center"><sub>${name} · recruiter-ready profile generated with <a href="${siteBase}/readme-builder.html">GitStore</a></sub></p>`;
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

    if (templateId === "devops-pipeline") {
      const repoBullets = repos.map((r) => `- **[${r.name}](${r.url})** — \`${r.language}\` · ★ ${r.stars} — ${r.description}`).join("\n");
      return `## Delivery pipeline\n\n# ${name} (\`@${username}\`)\n\n\`\`\`ini\nROLE=${role}\nPRIMARY_STACK=${langs.slice(0, 3).join(", ")}\nREPOS=${data.publicRepos}\nSTARS=${data.totalStars}\n\`\`\`\n\n> ${bio}\n\n## System signals\n\n| Repositories | Stars | Followers |\n| :---: | :---: | :---: |\n| **${data.publicRepos}** | **${data.totalStars}** | **${data.followers}** |\n\n## Shipped infrastructure & services\n\n${repoBullets}\n\n## Platform toolkit\n\n${renderTechBadgesMarkdown(stack)}`;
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
        sections.push(renderProfileHero(templateId, theme, data, custom, bannerHtml, siteBase));
      }

      if (blk.id === "gitstore") {
        const apps = data.gitstoreApps || [];
        if (apps.length > 0) {
          const cards = apps.slice(0, 4).map((a) =>
            `| **[${a.displayName}](${siteBase}/product.html?id=${encodeURIComponent(a.id)})** | ${a.category} | \`${a.version || "latest"}\` | [![Verified on GitStore](${siteBase}/data/badges/${encodeURIComponent(a.id)}.svg)](${siteBase}/product.html?id=${encodeURIComponent(a.id)}) |`
          ).join("\n");
          sections.push(
`## ${headings.gitstore}

| App / Repo | Category | Version | GitStore Badge |
| :--- | :--- | :--- | :--- |
${cards}`
          );
        } else {
          sections.push(
`## ${headings.gitstore}

Explore my open-source releases and tools on **[GitStore](${siteBase}/developer.html?u=${encodeURIComponent(username)})**.`
          );
        }
      }

      if (blk.id === "stats") {
        sections.push(renderThemedStats(templateId, theme, data));
      }

      if (blk.id === "projects") {
        const proj = renderThemedProjects(templateId, theme, repos);
        if (proj) sections.push(proj);
      }

      if (blk.id === "stack") {
        const badges = renderTechBadgesMarkdown(stack);
        if (badges) sections.push(`## ${headings.stack}\n\n${badges}`);
      }

      if (blk.id === "diagram") {
        const mmd = custom.mermaid || `flowchart LR\n  Idea[Idea] --> Code[GitHub Repo]\n  Code --> Release[GitHub Actions]\n  Release --> Store[GitStore Storefront]`;
        sections.push(`## ${headings.diagram}\n\n\`\`\`mermaid\n${mmd}\n\`\`\``);
      }

      if (blk.id === "socials") {
        sections.push(renderThemedSocials(templateId, theme, username, custom, data, siteBase));
      }
    }
    const footerSvg = renderThemedFooter(theme, siteBase);
    if (footerSvg) sections.push(footerSvg);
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
