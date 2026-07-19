import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabase = createClient(supabaseUrl, supabaseKey);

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

export async function getAccessToken() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token ?? null;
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
  const accessToken = await getAccessToken();
  if (!accessToken) {
    return { data: null, error: { message: "Sign in required" } };
  }

  return invokeEdgeFunction(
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
}
