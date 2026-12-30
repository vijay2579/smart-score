// Public link-preview page for shared predicted-question reports.
//
// GET /functions/v1/share-preview?t=<share_token>
//
// WhatsApp / Telegram / Facebook / LinkedIn / X crawlers do not run JavaScript,
// so a client-rendered SPA route can never show a rich preview. This function
// returns plain HTML with per-report Open Graph tags (no JS needed to read them)
// and immediately forwards real visitors to the app's /share/:token page.
//
// Env (optional): APP_URL (default: published Smart Score site),
//                 OG_IMAGE_URL (default: OG image on the published site).

const DEFAULT_APP_URL = "https://smtscore-fmjpyw9k.manus.space";
const DEFAULT_OG_IMAGE = "https://smtscore-fmjpyw9k.manus.space/og/share-predicted.png";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

async function loadShare(token: string) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !key || !token) return null;
  const res = await fetch(`${url}/rest/v1/rpc/get_shared_syllabus_report`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_token: token }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  return {
    subjectName: String(row.subject_name || "Subject").trim(),
    questionCount: Number(row.question_count) || 0,
    scheme: row.scheme || row.scheme_year || "",
  };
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
  <p style="margin:0;color:#94a3b8">Opening Smart Score…</p>
  <a href="${esc(appUrl)}">Open predicted questions</a>
</main>
<script>location.replace(${JSON.stringify(appUrl)});</script>
</body>
</html>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const appBase = (Deno.env.get("APP_URL") || DEFAULT_APP_URL).replace(/\/+$/, "");
  const image = Deno.env.get("OG_IMAGE_URL") || DEFAULT_OG_IMAGE;
  const token = new URL(req.url).searchParams.get("t")?.trim().slice(0, 128) || "";

  let share = null;
  try {
    share = await loadShare(token);
  } catch (_) {
    share = null;
  }

  const appUrl = token ? `${appBase}/share/${encodeURIComponent(token)}` : appBase;
  let title = "Smart Score · VTU Predicted Questions";
  let description = "Top predicted questions from VTU 2022 & 2025 past papers, module-wise, with model papers A & B.";
  if (share) {
    const n = share.questionCount || 40;
    title = clip(`${share.subjectName} · ${n} Predicted Questions`, 70);
    description = clip(
      `Module-wise top ${n} predicted questions for ${share.subjectName}${share.scheme ? ` (${share.scheme} scheme)` : ""} from VTU past papers, with 2 model papers. Free preview — log in to see all.`,
      160,
    );
  }

  return new Response(page({ title, description, appUrl, image, ok: Boolean(share) }), {
    status: 200,
    headers: {
      ...CORS,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
});
