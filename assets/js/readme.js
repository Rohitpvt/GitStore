const README_CACHE_TTL_MS = 10 * 60 * 1000;

const ALLOWED_TAGS = new Set([
  "div", "p", "span", "br", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "b", "em", "i", "del", "s", "u", "sub", "sup", "kbd", "mark",
  "a", "img", "picture", "source",
  "ul", "ol", "li", "input",
  "blockquote", "pre", "code",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  "details", "summary"
]);

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isRelativeUrl(url) {
  const s = (url || "").trim();
  if (!s || s.startsWith("#")) return false;
  return !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(s) && !s.startsWith("//");
}

function resolveGitHubUrl(rawUrl, { owner, repo, branch = "HEAD", isImage = false }) {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("#")) return trimmed;
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) {
    // Convert github.com/owner/repo/blob/branch/path image links to raw
    if (isImage) {
      const blobMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
      if (blobMatch) {
        return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}`;
      }
    }
    return trimmed;
  }
  if (isRelativeUrl(trimmed) && owner && repo) {
    const cleanPath = trimmed.replace(/^\.?\//, "");
    const encOwner = encodeURIComponent(owner);
    const encRepo = encodeURIComponent(repo);
    const encBranch = encodeURIComponent(branch || "HEAD");
    return isImage
      ? `https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/${cleanPath}`
      : `https://github.com/${encOwner}/${encRepo}/blob/${encBranch}/${cleanPath}`;
  }
  return "";
}

function sanitizeAndResolveHtml(rawHtml, ctx) {
  const doc = new DOMParser().parseFromString(rawHtml, "text/html");

  const walk = (node) => {
    const children = [...node.childNodes];
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        if (["script", "style", "iframe", "object", "embed", "svg", "math"].includes(tag)) {
          child.remove();
        } else {
          // Unwrap unknown formatting tags while keeping inner content
          walk(child);
          child.replaceWith(...child.childNodes);
        }
        continue;
      }

      // Strip unsafe attributes, keep safe subset
      for (const attr of [...child.attributes]) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on") || name === "style" || name === "srcdoc") {
          child.removeAttribute(attr.name);
          continue;
        }
        const safeAttrs = new Set([
          "href", "src", "srcset", "alt", "title", "align",
          "width", "height", "colspan", "rowspan", "open",
          "type", "checked", "disabled", "class"
        ]);
        if (!safeAttrs.has(name)) {
          child.removeAttribute(attr.name);
        }
      }

      if (tag === "input") {
        if (child.getAttribute("type") !== "checkbox") {
          child.remove();
          continue;
        }
        child.setAttribute("disabled", "");
      }

      if (tag === "a") {
        const resolved = resolveGitHubUrl(child.getAttribute("href"), { ...ctx, isImage: false });
        if (!resolved) {
          child.removeAttribute("href");
        } else {
          child.setAttribute("href", resolved);
          if (!resolved.startsWith("#")) {
            child.setAttribute("target", "_blank");
            child.setAttribute("rel", "noopener noreferrer");
          }
        }
      }

      if (tag === "img") {
        const resolved = resolveGitHubUrl(child.getAttribute("src"), { ...ctx, isImage: true });
        if (!resolved) {
          child.remove();
          continue;
        }
        child.setAttribute("src", resolved);
        child.setAttribute("loading", "lazy");
        if (/shields\.io|badgen\.net|badge\.svg|\/badge/i.test(resolved)) {
          child.classList.add("readme-badge");
        }
      }

      if (tag === "source") {
        const srcset = child.getAttribute("srcset");
        if (srcset) {
          const first = srcset.split(",")[0].trim().split(/\s+/)[0];
          const resolved = resolveGitHubUrl(first, { ...ctx, isImage: true });
          if (resolved) child.setAttribute("srcset", resolved);
          else child.remove();
        }
      }

      if (tag === "class") {
        child.removeAttribute("class");
      }

      walk(child);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

function parseInlineMarkdown(text) {
  const inlineCodeTokens = [];
  let out = text.replace(/`([^`]+)`/g, (_, code) => {
    const idx = inlineCodeTokens.length;
    inlineCodeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000IC${idx}\u0000`;
  });

  // Linked image: [![alt](img)](href)
  out = out.replace(/\[!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\]\(([^)\s]+)\)/g, (_, alt, img, title, href) => {
    const tAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<a href="${escapeHtml(href)}"><img src="${escapeHtml(img)}" alt="${escapeHtml(alt)}"${tAttr} /></a>`;
  });

  // Image: ![alt](src)
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, img, title) => {
    const tAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<img src="${escapeHtml(img)}" alt="${escapeHtml(alt)}"${tAttr} />`;
  });

  // Link: [label](href)
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, label, href, title) => {
    const tAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<a href="${escapeHtml(href)}"${tAttr}>${label}</a>`;
  });

  // Bold, italic, strikethrough
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");
  out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  // Bare URLs (not inside HTML attributes)
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>');

  return out.replace(/\u0000IC(\d+)\u0000/g, (_, i) => inlineCodeTokens[Number(i)] || "");
}

function isTableSeparator(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

export function renderGitHubReadme(markdown, ctx = {}) {
  const source = String(markdown || "").replace(/\r\n?/g, "\n").trim();
  if (!source) return `<p class="text-muted">No README available for this repository.</p>`;

  // 1. Extract fenced code blocks
  const codeBlocks = [];
  const withPlaceholders = source.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
    const idx = codeBlocks.length;
    const langAttr = lang ? ` data-lang="${escapeHtml(lang)}"` : "";
    codeBlocks.push(`<pre${langAttr}><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
    return `\n\u0000CB${idx}\u0000\n`;
  });

  const lines = withPlaceholders.split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Code block placeholder
    const cbMatch = trimmed.match(/^\u0000CB(\d+)\u0000$/);
    if (cbMatch) {
      blocks.push(codeBlocks[Number(cbMatch[1])] || "");
      i += 1;
      continue;
    }

    // Raw HTML block lines (e.g. <div...>, <p...>, <table...>, <details...>, <img...>, <hr...>)
    if (/^<\/?(div|p|table|thead|tbody|tr|th|td|details|summary|blockquote|h[1-6]|ul|ol|li|pre|hr|br|img|a|picture|source)\b/i.test(trimmed)) {
      const htmlLines = [line];
      i += 1;
      // Collect contiguous non-blank HTML/text block until blank line if inside a container tag, or single line if self-closing
      while (i < lines.length && lines[i].trim() !== "" && !/^#{1,6}\s/.test(lines[i].trim()) && !/^\u0000CB\d+\u0000$/.test(lines[i].trim())) {
        htmlLines.push(lines[i]);
        i += 1;
      }
      blocks.push(htmlLines.join("\n"));
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      blocks.push(`<h${level}>${parseInlineMarkdown(hMatch[2].trim())}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push("<hr />");
      i += 1;
      continue;
    }

    // Pipe Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thHtml = headers.map((h) => `<th>${parseInlineMarkdown(h)}</th>`).join("");
      const bodyHtml = rows
        .map((r) => `<tr>${headers.map((_, idx) => `<td>${parseInlineMarkdown(r[idx] || "")}</td>`).join("")}</tr>`)
        .join("");
      blocks.push(`<div class="readme-table-wrap"><table><thead><tr>${thHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`);
      continue;
    }

    // Blockquote & GitHub Alerts ([!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION])
    if (/^>\s?/.test(trimmed)) {
      const quoteLines = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const alertMatch = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (alertMatch) {
        const kind = alertMatch[1].toLowerCase();
        const body = quoteLines.slice(1).map((l) => parseInlineMarkdown(l)).join("<br />");
        blocks.push(`<blockquote class="readme-alert readme-alert-${kind}"><strong class="readme-alert-title">${alertMatch[1].toUpperCase()}</strong><div>${body}</div></blockquote>`);
      } else {
        blocks.push(`<blockquote>${quoteLines.map((l) => parseInlineMarkdown(l)).join("<br />")}</blockquote>`);
      }
      continue;
    }

    // Unordered / Task list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const itemText = lines[i].trim().replace(/^[-*+]\s+/, "");
        const taskMatch = itemText.match(/^\[([ xX])\]\s+(.+)$/);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === "x" ? " checked" : "";
          items.push(`<li class="readme-task"><input type="checkbox"${checked} disabled /> ${parseInlineMarkdown(taskMatch[2])}</li>`);
        } else {
          items.push(`<li>${parseInlineMarkdown(itemText)}</li>`);
        }
        i += 1;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const itemText = lines[i].trim().replace(/^\d+\.\s+/, "");
        items.push(`<li>${parseInlineMarkdown(itemText)}</li>`);
        i += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph
    const pLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,6}\s|>\s?|[-*+]\s+|\d+\.\s+|(-{3,}|\*{3,}|_{3,})$|\u0000CB\d+\u0000$)/.test(lines[i].trim()) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      pLines.push(lines[i]);
      i += 1;
    }
    blocks.push(`<p>${parseInlineMarkdown(pLines.join(" "))}</p>`);
  }

  return sanitizeAndResolveHtml(blocks.join("\n"), ctx);
}

export async function fetchGitHubReadme(owner, repo, branch = "HEAD") {
  const cacheKey = `gh-readme:${owner}/${repo}@${branch}`;
  try {
    const raw = sessionStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.ts < README_CACHE_TTL_MS) {
        return parsed.text;
      }
    }
  } catch {}

  const encOwner = encodeURIComponent(owner);
  const encRepo = encodeURIComponent(repo);
  const encBranch = encodeURIComponent(branch || "HEAD");
  const candidates = ["README.md", "readme.md", "SKILL.md"];

  for (const file of candidates) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${encOwner}/${encRepo}/${encBranch}/${file}`);
      if (res.ok) {
        const text = await res.text();
        if (text.trim()) {
          try {
            sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), text }));
          } catch {}
          return text;
        }
      }
    } catch {}
  }
  return "";
}
