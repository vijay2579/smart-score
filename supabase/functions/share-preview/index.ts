// WhatsApp / Telegram / Facebook / LinkedIn / X crawlers need server-rendered
// Open Graph metadata. Human clicks are forwarded to the Smart Score app route.
import {
  buildShareAppUrl,
  isValidReportShareToken,
  normalizeShareAppBase,
} from "../_shared/report-share.ts";

const DEFAULT_APP_URL = "https://smtscore-fmjpyw9k.manus.space";
const DEFAULT_OG_IMAGE = "https://smtscore-fmjpyw9k.manus.space/og/share-predicted.png";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

function safeImageUrl(value: string | undefined): string {
  const candidate = value || DEFAULT_OG_IMAGE;
  try {
    const url = new URL(candidate);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    // Use the fixed trusted image URL below.
  }
  return DEFAULT_OG_IMAGE;
}

async function loadShare(token: string) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !key || !isValidReportShareToken(token)) return null;
  const res = await fetch(`${url}/rest/v1/rpc/get_shared_syllabus_report`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const subjectName = typeof row.subject_name === "string" ? row.subject_name.trim() : "";
  const questionCount = Number(row.question_count);
  if (!subjectName || subjectName.length > 160 || !Number.isInteger(questionCount) || questionCount < 1 || questionCount > 40) {
    return null;
  }
  const scheme = typeof row.scheme === "string" && row.scheme.length <= 80
    ? row.scheme.trim()
    : typeof row.scheme_year === "string" && row.scheme_year.length <= 80
      ? row.scheme_year.trim()
      : "";
  return { subjectName, questionCount, scheme };
}

function page({ title, description, appUrl, image, ok }: { title: string; description: string; appUrl: string; image: string; ok: boolean }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${ok ? "" : '<meta name="robots" content="noindex" />'}
<link rel="canonical" href="${esc(appUrl)}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="Smart Score" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${esc(appUrl)}" />
<meta property="og:image" content="${esc(image)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${esc(title)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(image)}" />
<meta http-equiv="refresh" content="0;url=${esc(appUrl)}" />
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f172a;color:#e2e8f0;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}main{max-width:28rem}a{display:inline-block;margin-top:12px;padding:12px 20px;border-radius:999px;background:#3b82f6;color:#fff;text-decoration:none;font-weight:600}</style>
</head>
<body>
<main>
  <h1 style="font-size:1.35rem;margin:0 0 6px">${esc(title)}</h1>
  <p style="margin:0;color:#94a3b8">Opening the shared page in Smart Score…</p>
  <a href="${esc(appUrl)}">Open shared questions</a>
</main>
<script>location.replace(${JSON.stringify(appUrl)});</script>
</body>
</html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "GET") return new Response("Method not allowed.", { status: 405, headers: CORS });

  const appBase = normalizeShareAppBase(Deno.env.get("APP_URL"), DEFAULT_APP_URL);
  const image = safeImageUrl(Deno.env.get("OG_IMAGE_URL"));
  const tokenParams = new URL(req.url).searchParams.getAll("t");
  const suppliedToken = tokenParams.length === 1 ? tokenParams[0] : "";
  const token = isValidReportShareToken(suppliedToken) ? suppliedToken.toLowerCase() : "";

  let share: Awaited<ReturnType<typeof loadShare>> = null;
  if (token) {
    try {
      share = await loadShare(token);
    } catch {
      share = null;
    }
  }

  const appUrl = token ? buildShareAppUrl(appBase, token) : `${appBase}/dashboard`;
  let title = "Smart Score · VTU Predicted Questions";
  let description = "Preview selected predicted questions, then open the shared page in Smart Score.";
  if (share) {
    title = clip(`${share.subjectName} · ${share.questionCount} Predicted Questions`, 70);
    description = clip(
      `Preview selected predicted questions for ${share.subjectName}${share.scheme ? ` (${share.scheme} scheme)` : ""}. Tap to open the shared report in Smart Score.`,
      160,
    );
  }

  return new Response(page({ title, description, appUrl, image, ok: Boolean(share) }), {
    status: 200,
    headers: {
      ...CORS,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
});
