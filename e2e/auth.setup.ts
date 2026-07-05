import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as setup } from "@playwright/test";
import { E2E_CATALOG, E2E_USER, getSupabaseStorageKey, getTestEnv } from "./helpers/env";
import { createTestSupabaseClient } from "./helpers/supabase";

const authDir = path.join(path.dirname(fileURLToPath(import.meta.url)), ".auth");
const studentStatePath = path.join(authDir, "student.json");

setup("authenticate E2E student", async ({ page }) => {
  const env = getTestEnv();
  const admin = createTestSupabaseClient(env.supabaseUrl, env.serviceRoleKey);

  const existing = await admin.auth.admin.listUsers({ perPage: 200 });
  let userId = existing.data.users.find((user) => user.email === E2E_USER.email)?.id;

  if (!userId) {
    const created = await admin.auth.admin.createUser({
      email: E2E_USER.email,
      password: E2E_USER.password,
      email_confirm: true,
      user_metadata: {
        full_name: "E2E Student",
        given_name: "E2E",
        family_name: "Student",
      },
    });
    if (created.error) throw created.error;
    userId = created.data.user.id;
  }

  const { error: profileError } = await admin.from("app_user").upsert(
    {
      id: userId,
      first_name: "E2E",
      last_name: "Student",
      university_id: E2E_CATALOG.universityId,
      program_id: E2E_CATALOG.programId,
      branch_id: E2E_CATALOG.branchId,
      current_sem: 5,
      phone: "9876543210",
    },
    { onConflict: "id" },
  );
  if (profileError) throw profileError;

  const anon = createTestSupabaseClient(env.supabaseUrl, env.anonKey);
  const signedIn = await anon.auth.signInWithPassword({
    email: E2E_USER.email,
    password: E2E_USER.password,
  });
  if (signedIn.error || !signedIn.data.session) {
    throw signedIn.error ?? new Error("Failed to sign in E2E student");
  }

  const storageKey = getSupabaseStorageKey(env.supabaseUrl);
  await page.goto("/");
  await page.evaluate(
    ({ key, session }) => {
      localStorage.setItem(key, JSON.stringify(session));
    },
    { key: storageKey, session: signedIn.data.session },
  );

  await page.goto("/dashboard");
  await page.getByRole("main").waitFor();
  await page.getByText(/useful ai insights/i).first().waitFor();

  mkdirSync(authDir, { recursive: true });
  await page.context().storageState({ path: studentStatePath });
});
