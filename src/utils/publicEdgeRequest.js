const STAGING_ORIGIN = "https://oxzejyvnegziudlolxow.supabase.co";
const PUBLIC_READ_FUNCTIONS = new Set(["public-vtu-catalog", "student-page-data"]);

/** Public reads never inherit the Supabase SDK's API key or account session. */
export async function publicEdgeRequest(functionName, body, options = {}) {
  if (!PUBLIC_READ_FUNCTIONS.has(functionName)) {
    return { error: { status: "CUSTOM_ERROR", error: "Unsupported public read endpoint." } };
  }
  const baseUrl = options.baseUrl ?? import.meta.env?.VITE_SUPABASE_URL;
  if (baseUrl?.replace(/\/$/, "") !== STAGING_ORIGIN) {
    return { error: { status: "CUSTOM_ERROR", error: "The public data service is not configured." } };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000);
  try {
    const headers = { "Content-Type": "application/json" };
    // A caller may explicitly supply a verified account token for a login-required
    // page. Public catalog requests cannot carry any account credentials.
    if (functionName === "student-page-data" && options.accessToken) {
      headers.Authorization = `Bearer ${options.accessToken}`;
    }
    const response = await (options.fetchImpl ?? fetch)(`${STAGING_ORIGIN}/functions/v1/${functionName}`, {
      method: "POST",
      headers,
      credentials: "omit",
      cache: "no-store",
      body: JSON.stringify(body),
      signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal,
    });
    const text = await response.text();
    if (text.length > 2 * 1024 * 1024) throw new Error("The public data response is too large.");
    let data;
    try { data = JSON.parse(text); } catch { throw new Error("The public data service returned an invalid response."); }
    if (!response.ok || data?.error) {
      return { error: {
        status: response.status,
        error: typeof data?.error === "string" ? data.error : "Could not load public data. Please try again.",
      } };
    }
    return { data };
  } catch (error) {
    return { error: {
      status: "FETCH_ERROR",
      error: error?.name === "AbortError" ? "Loading took too long. Please try again." : "Could not load public data. Please try again.",
    } };
  } finally {
    clearTimeout(timeout);
  }
}
