import { createClient } from "@supabase/supabase-js";

// Smart Score runs on the staging project only. The publishable keys below are
// public (they ship in every browser bundle). If a build has the staging URL
// but a key from another project, REST/auth/edge calls all fail with
// "Invalid API key", so fall back to the staging key in that case.
const STAGING_URL = "https://oxzejyvnegziudlolxow.supabase.co";
const STAGING_KEY = "sb_publishable_K5PgyVVGYNF0JJcnyNUphA_g2AdaYeG";

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || STAGING_URL;
const envKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
export const supabaseKey =
  supabaseUrl.replace(/\/$/, "") === STAGING_URL && !envKey.startsWith("sb_publishable_K5PgyVVGYNF0JJcnyNUphA")
    ? STAGING_KEY
    : envKey || STAGING_KEY;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // Use PKCE so OAuth returns a short-lived code instead of bearer tokens in the URL fragment.
    flowType: "pkce",
    detectSessionInUrl: true,
  },
});

function isTransientEdgeError(error) {
  const message = String(error?.message ?? error ?? "").toLowerCase();
  return (
    message.includes("failed to send a request to the edge function") ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("timeout") ||
    message.includes("503") ||
    message.includes("504") ||
    message.includes("546")
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isJwtExpiringSoon(accessToken, skewSeconds = 60) {
  if (!accessToken) return true;
  try {
    const payloadPart = accessToken.split(".")[1];
    if (!payloadPart) return true;
    const payload = JSON.parse(atob(payloadPart.replace(/-/g, "+").replace(/_/g, "/")));
    const expMs = Number(payload?.exp) * 1000;
    if (!Number.isFinite(expMs)) return true;
    return expMs <= Date.now() + skewSeconds * 1000;
  } catch {
    return true;
  }
}

async function getAccessToken({ forceRefresh = false } = {}) {
  if (forceRefresh) {
    const { data, error } = await supabase.auth.refreshSession();
    if (!error && data.session?.access_token) {
      return data.session.access_token;
    }
  }

  // Prefer local session (no network). Only hit /auth/v1/user when the JWT
  // is missing or near expiry — polling must not call getUser every few seconds.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token ?? null;
  if (!token) return null;

  if (!isJwtExpiringSoon(token)) {
    return token;
  }

  const { data, error } = await supabase.auth.refreshSession();
  if (!error && data.session?.access_token) {
    return data.session.access_token;
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const {
    data: { session: nextSession },
  } = await supabase.auth.getSession();
  return nextSession?.access_token ?? null;
}

function isSignInRequiredFailure(result) {
  if (result?.data?.error === "Sign in required") return true;
  const message = String(result?.error?.message ?? "");
  return message.includes("Sign in required");
}

// Retries cold-start / network blips that often fail only on the first
// invoke after idle. Does not retry application errors (4xx body).
export async function invokeEdgeFunction(name, options = {}, { retries = 2, delayMs = 800 } = {}) {
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const { data, error } = await supabase.functions.invoke(name, options);
    if (!error) return { data, error: null };

    lastError = error;
    if (!isTransientEdgeError(error) || attempt === retries) {
      return { data, error };
    }

    await sleep(delayMs * (attempt + 1));
  }

  return { data: null, error: lastError };
}

export async function invokeAuthenticatedEdgeFunction(
  name,
  options = {},
  invokeOptions = {},
) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const accessToken = await getAccessToken({ forceRefresh: attempt > 0 });
    if (!accessToken) {
      return { data: null, error: { message: "Sign in required" } };
    }

    const result = await invokeEdgeFunction(
      name,
      {
        ...options,
        headers: {
          ...(options.headers ?? {}),
          Authorization: `Bearer ${accessToken}`,
        },
      },
      invokeOptions,
    );

    if (!isSignInRequiredFailure(result) || attempt === 1) {
      return result;
    }
  }

  return { data: null, error: { message: "Sign in required" } };
}
