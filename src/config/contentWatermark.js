/**
 * Tiled overlay watermark for licensed content (questions, PDF preview).
 *
 * Change `brandLabel` any time — e.g. "smartscore.in" or your full website URL.
 * Per-user email is appended when signed in to deter sharing (not a hard block).
 */
export const CONTENT_WATERMARK_CONFIG = {
  brandLabel: "Smart Score",
  includeUserEmail: true,
  opacity: 0.07,
  pdfOpacity: 0.09,
};

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

export function getWatermarkText(user) {
  const { brandLabel, includeUserEmail } = CONTENT_WATERMARK_CONFIG;
  if (includeUserEmail && user?.email) {
    return `${brandLabel} • ${user.email}`;
  }
  return brandLabel;
}

export function buildWatermarkBackground(text) {
  const safe = escapeXml(text);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='360' height='180' viewBox='0 0 360 180'><text x='-12' y='100' font-size='18' font-family='sans-serif' font-weight='600' fill='%230f172a' transform='rotate(-28 180 90)'>${safe}</text></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Inline style for a tiled watermark layer (pass auth user when available). */
export function getWatermarkStyle(user, { opacity } = {}) {
  const resolvedOpacity = opacity ?? CONTENT_WATERMARK_CONFIG.opacity;
  return {
    backgroundImage: buildWatermarkBackground(getWatermarkText(user)),
    opacity: resolvedOpacity,
  };
}
