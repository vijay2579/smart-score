const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/i;

export function isValidReportShareToken(value: unknown): value is string {
  return typeof value === "string" && SHARE_TOKEN_PATTERN.test(value);
}

function parseSafeWebBase(value: string): string | null {
  try {
    const url = new URL(value);
    const localHttp = url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      (url.protocol !== "https:" && !localHttp) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export function normalizeShareAppBase(value: string | undefined, fallback: string): string {
  return parseSafeWebBase(value || "") ?? parseSafeWebBase(fallback) ?? "https://smart-score.in";
}

export function buildShareAppUrl(appBase: string, token: string): string {
  if (!isValidReportShareToken(token)) throw new TypeError("Invalid share token.");
  const safeBase = parseSafeWebBase(appBase);
  if (!safeBase) throw new TypeError("Invalid Smart Score app URL.");
  return `${safeBase}/share/${token.toLowerCase()}`;
}
