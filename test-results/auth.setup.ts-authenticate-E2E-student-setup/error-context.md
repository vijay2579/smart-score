# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.setup.ts >> authenticate E2E student
- Location: e2e/auth.setup.ts:11:1

# Error details

```
Error: Node.js 20 detected without native WebSocket support.

Suggested solution: For Node.js < 22, install "ws" package and provide it via the transport option:
import ws from "ws"
new RealtimeClient(url, { transport: ws })
```

# Test source

```ts
  1  | import { mkdirSync } from "node:fs";
  2  | import path from "node:path";
  3  | import { fileURLToPath } from "node:url";
  4  | import { test as setup } from "@playwright/test";
  5  | import { createClient } from "@supabase/supabase-js";
  6  | import { E2E_CATALOG, E2E_USER, getSupabaseStorageKey, getTestEnv } from "./helpers/env";
  7  | 
  8  | const authDir = path.join(path.dirname(fileURLToPath(import.meta.url)), ".auth");
  9  | const studentStatePath = path.join(authDir, "student.json");
  10 | 
  11 | setup("authenticate E2E student", async ({ page }) => {
  12 |   const env = getTestEnv();
> 13 |   const admin = createClient(env.supabaseUrl, env.serviceRoleKey, {
     |                 ^ Error: Node.js 20 detected without native WebSocket support.
  14 |     auth: { autoRefreshToken: false, persistSession: false },
  15 |   });
  16 | 
  17 |   const existing = await admin.auth.admin.listUsers({ perPage: 200 });
  18 |   let userId = existing.data.users.find((user) => user.email === E2E_USER.email)?.id;
  19 | 
  20 |   if (!userId) {
  21 |     const created = await admin.auth.admin.createUser({
  22 |       email: E2E_USER.email,
  23 |       password: E2E_USER.password,
  24 |       email_confirm: true,
  25 |       user_metadata: {
  26 |         full_name: "E2E Student",
  27 |         given_name: "E2E",
  28 |         family_name: "Student",
  29 |       },
  30 |     });
  31 |     if (created.error) throw created.error;
  32 |     userId = created.data.user.id;
  33 |   }
  34 | 
  35 |   const { error: profileError } = await admin.from("app_user").upsert(
  36 |     {
  37 |       id: userId,
  38 |       first_name: "E2E",
  39 |       last_name: "Student",
  40 |       university_id: E2E_CATALOG.universityId,
  41 |       program_id: E2E_CATALOG.programId,
  42 |       branch_id: E2E_CATALOG.branchId,
  43 |       current_sem: 5,
  44 |       phone: "9876543210",
  45 |     },
  46 |     { onConflict: "id" },
  47 |   );
  48 |   if (profileError) throw profileError;
  49 | 
  50 |   const anon = createClient(env.supabaseUrl, env.anonKey, {
  51 |     auth: { autoRefreshToken: false, persistSession: false },
  52 |   });
  53 |   const signedIn = await anon.auth.signInWithPassword({
  54 |     email: E2E_USER.email,
  55 |     password: E2E_USER.password,
  56 |   });
  57 |   if (signedIn.error || !signedIn.data.session) {
  58 |     throw signedIn.error ?? new Error("Failed to sign in E2E student");
  59 |   }
  60 | 
  61 |   const storageKey = getSupabaseStorageKey(env.supabaseUrl);
  62 |   await page.goto("/");
  63 |   await page.evaluate(
  64 |     ({ key, session }) => {
  65 |       localStorage.setItem(key, JSON.stringify(session));
  66 |     },
  67 |     { key: storageKey, session: signedIn.data.session },
  68 |   );
  69 | 
  70 |   await page.goto("/dashboard");
  71 |   await page.getByRole("main").waitFor();
  72 |   await page.getByText(/useful ai insights/i).first().waitFor();
  73 | 
  74 |   mkdirSync(authDir, { recursive: true });
  75 |   await page.context().storageState({ path: studentStatePath });
  76 | });
  77 | 
```