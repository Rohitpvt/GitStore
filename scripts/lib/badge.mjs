import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./github.mjs";

export const BADGES_DIR = path.join(DATA_DIR, "badges");

function escapeXml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatStarsCompact(stars = 0) {
  const n = Number(stars) || 0;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return String(n);
}

export function renderBadgeSvg(product = {}) {
  const isVerified = Boolean(product.verifiedOwner);
  const leftLabel = isVerified ? "VERIFIED ON GITSTORE" : "AVAILABLE ON GITSTORE";
  const version = String(product.version || "latest").slice(0, 16);
  const stars = Number(product.stars) || 0;
  const rightLabel = stars > 0 ? `${version} · ★ ${formatStarsCompact(stars)}` : version;

  const leftWidth = Math.max(148, Math.round(leftLabel.length * 6.9 + 34));
  const rightWidth = Math.max(58, Math.round(rightLabel.length * 7.2 + 20));
  const totalWidth = leftWidth + rightWidth;
  const accent = isVerified ? "#00ff66" : "#05d9e8";

  const leftTextX = 24 + (leftWidth - 24) / 2;
  const rightTextX = leftWidth + rightWidth / 2;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="24" role="img" aria-label="${escapeXml(leftLabel)}: ${escapeXml(rightLabel)}">
  <title>${escapeXml(leftLabel)}: ${escapeXml(rightLabel)}</title>
  <rect width="${leftWidth}" height="24" fill="#0a0a0d"/>
  <rect x="${leftWidth}" width="${rightWidth}" height="24" fill="${accent}"/>
  <rect x="0.5" y="0.5" width="${totalWidth - 1}" height="23" fill="none" stroke="#22252a"/>
  <g transform="translate(7, 5)">
    <rect x="1" y="1" width="12" height="12" fill="none" stroke="${accent}" stroke-width="1.6"/>
    <path d="M4.5 7L6.3 8.8L9.8 5.2" fill="none" stroke="${accent}" stroke-width="1.6" stroke-linecap="square"/>
  </g>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="10.5" font-weight="700" text-anchor="middle">
    <text x="${leftTextX}" y="15.5" fill="#f4f4f6" letter-spacing="0.4">${escapeXml(leftLabel)}</text>
    <text x="${rightTextX}" y="15.5" fill="#040405" letter-spacing="0.3">${escapeXml(rightLabel)}</text>
  </g>
</svg>
`;
}

export async function writeProductBadge(product) {
  if (!product?.id || !/^[A-Za-z0-9_-]+$/.test(String(product.id))) return null;
  await fs.mkdir(BADGES_DIR, { recursive: true });
  const badgePath = path.resolve(BADGES_DIR, `${product.id}.svg`);
  if (!badgePath.startsWith(BADGES_DIR + path.sep)) return null;
  await fs.writeFile(badgePath, renderBadgeSvg(product), "utf8");
  return badgePath;
}
