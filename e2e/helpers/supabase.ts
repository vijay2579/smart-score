import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseClientOptions } from "@supabase/supabase-js";
import ws from "ws";

type ClientOptions = SupabaseClientOptions<"public">;

/** Supabase client for Playwright setup scripts running in Node (< 22 needs `ws`). */
export function createTestSupabaseClient(
  supabaseUrl: string,
  key: string,
  options: ClientOptions = {},
): SupabaseClient {
  return createClient(supabaseUrl, key, {
    ...options,
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      ...options.auth,
    },
    realtime: {
      transport: ws,
      ...options.realtime,
    },
  });
}
