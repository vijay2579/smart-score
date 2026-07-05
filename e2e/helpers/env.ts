/** Fixed catalog UUIDs from supabase/seed.sql */
export const E2E_CATALOG = {
  universityId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  programId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  branchId: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  subjectId: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
} as const;

export const E2E_USER = {
  email: process.env.E2E_TEST_EMAIL ?? "e2e-student@smart-score.test",
  password: process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-32chars-min!!",
} as const;

/** Default keys for `supabase start` local stack */
const LOCAL_SUPABASE_URL = "http://127.0.0.1:54321";
const LOCAL_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
const LOCAL_SERVICE_ROLE_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3T0Ek3Yhyk";

export function getTestEnv() {
  return {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5173",
    supabaseUrl: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? LOCAL_SUPABASE_URL,
    anonKey:
      process.env.SUPABASE_ANON_KEY ??
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
      LOCAL_ANON_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? LOCAL_SERVICE_ROLE_KEY,
  };
}

export function getSupabaseStorageKey(supabaseUrl: string) {
  const hostname = new URL(supabaseUrl).hostname;
  const ref = hostname.split(".")[0];
  return `sb-${ref}-auth-token`;
}
