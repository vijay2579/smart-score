# Smart Score

Exam-prep web app for engineering students: browse past-paper questions, star questions for revision, AI syllabus search, model papers, and subscriptions — backed by **Supabase** (Postgres, Auth, Storage, Edge Functions) and a **React + Vite** frontend.

This guide walks through running the project **from scratch** on a new machine.

---

## What you need installed

| Tool | Why | Suggested version |
|------|-----|-------------------|
| **Node.js** | Runs Vite / npm | 20.x LTS or newer |
| **npm** | Installs dependencies | Comes with Node |
| **Git** | Clone the repo | Any recent version |
| **Supabase account** | Database, auth, storage, edge functions | [supabase.com](https://supabase.com) |
| **Supabase CLI** (optional) | Deploy edge functions from your machine | [Install guide](https://supabase.com/docs/guides/cli) |

You do **not** need Docker for basic frontend development if you use a hosted Supabase project.

---

## Architecture (30-second map)

```
Browser (React + Vite)
    │
    ├─► Supabase Auth        Google sign-in
    ├─► Supabase Postgres    questions, topics, bookmarks, reports, …
    ├─► Supabase Storage     PDFs (question papers, model papers)
    └─► Supabase Edge Fn     AI search, payments, paper ingestion, …
```

- **Frontend env** (`.env`): only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- **Edge function secrets** (Supabase dashboard / CLI): `GEMINI_API_KEY`, Razorpay keys, etc. These never go in `.env`.

---

## Step 1 — Clone and install dependencies

```bash
git clone <your-repo-url> smart-score
cd smart-score
npm install
```

**What this does:** downloads React, Vite, Tailwind, Supabase JS client, and other packages listed in `package.json`.

**Verify:**

```bash
npm run build
```

A successful build means the frontend compiles. It does not prove Supabase is configured yet.

---

## Step 2 — Create a Supabase project

1. Go to [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Pick a region close to your users (e.g. Mumbai/Singapore for India).
3. Save the database password somewhere safe.

**Why:** Every API call from the app (login, questions, starring, AI search) goes to this project.

---

## Step 3 — Set up the database (schema + permissions)

The SQL lives in `supabase/schema/` and must be run **in order**:

| File | Purpose |
|------|---------|
| `01_schema.sql` | Tables, indexes, seed rows (pricing defaults, paywall caps, credit packs, storage bucket for model papers) |
| `02_permissions.sql` | `GRANT`s, Row Level Security policies, `is_admin_user()`, RPCs |

### How to run

**Option A — Supabase SQL Editor (easiest for first setup)**

1. Dashboard → **SQL** → **New query**.
2. Paste the full contents of `01_schema.sql` → **Run**.
3. Paste the full contents of `02_permissions.sql` → **Run**.

**Option B — `psql`**

```bash
psql "$DATABASE_URL" -f supabase/schema/01_schema.sql
psql "$DATABASE_URL" -f supabase/schema/02_permissions.sql
```

### Important notes

- `01_schema.sql` starts with `DROP TABLE …` — **only run on a fresh/empty project** unless you intend a full reset.
- The schema seeds **configuration** (paywall limits, credit packs, pricing defaults) but **not exam content** (universities, subjects, questions). Those come from paper ingestion (Step 9) or manual inserts.
- Extensions required: `vector`, `pgcrypto` (created automatically by the script).

---

## Step 4 — Configure Google sign-in

The app signs in with **Google OAuth** only (`src/lib/auth.js`).

1. Supabase Dashboard → **Authentication** → **Providers** → **Google** → Enable.
2. Create OAuth credentials in [Google Cloud Console](https://console.cloud.google.com/apis/credentials):
   - Application type: **Web application**
   - Authorized redirect URI: copy from Supabase Google provider page (looks like `https://<project-ref>.supabase.co/auth/v1/callback`)
3. Paste **Client ID** and **Client secret** into Supabase.
4. Supabase → **Authentication** → **URL configuration**:
   - **Site URL**: `http://localhost:5173` for local dev
   - **Redirect URLs**: add `http://localhost:5173/**` and your production URL when you deploy

**Why:** Without this, “Continue with Google” on `/sign-in` will fail.

---

## Step 5 — Storage buckets

| Bucket | Created by schema? | Purpose |
|--------|-------------------|---------|
| `model-papers` | Yes (`01_schema.sql`) | AI-generated model paper PDFs |
| `question-papers` | Yes (`01_schema.sql`) | Uploaded/scanned past-paper PDFs |

Create `question-papers` in Dashboard → **Storage** → **New bucket** if the schema insert did not run:

- Name: `question-papers`
- Public: **Yes** (PDFs are served via public URLs in the app)

Optional: configure a **Storage webhook** on this bucket to call the `handle-paper-upload` edge function when files are uploaded (see Step 7). Without uploads, the question bank stays empty.

---

## Step 6 — Frontend environment variables

```bash
cp .env.example .env
```

Edit `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_or_anon_key
```

Find both in **Project Settings → API**:

- **Project URL** → `VITE_SUPABASE_URL`
- **Publishable key** (or legacy **anon** key) → `VITE_SUPABASE_PUBLISHABLE_KEY`

**Never** put `service_role` in `.env` — Vite exposes `VITE_*` to the browser.

---

## Step 7 — Deploy edge functions and secrets

Edge functions live in `supabase/functions/`. The app calls them for AI features and payments.

### 7a. Install and link Supabase CLI (one-time)

```bash
npm install -g supabase   # or use npx supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

### 7b. Set secrets

Minimum for **AI features** (syllabus search + model papers):

```bash
supabase secrets set GEMINI_API_KEY=your_google_ai_studio_key
# optional:
supabase secrets set GEMINI_MODEL=gemini-2.5-flash
```

For **Razorpay payments** (subscriptions + search credits):

```bash
supabase secrets set RAZORPAY_KEY_ID=rzp_test_...
supabase secrets set RAZORPAY_KEY_SECRET=...
supabase secrets set RAZORPAY_WEBHOOK_SECRET=...
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically when functions run on Supabase.

### 7c. Deploy all functions

```bash
supabase functions deploy syllabus-search
supabase functions deploy generate-model-papers
supabase functions deploy create-payment-order
supabase functions deploy verify-payment
supabase functions deploy create-credit-order
supabase functions deploy verify-credit-payment
supabase functions deploy razorpay-webhook
supabase functions deploy handle-paper-upload
supabase functions deploy parse-question-paper
```

| Function | Used for |
|----------|----------|
| `syllabus-search` | Units & Modules AI report |
| `generate-model-papers` | Model Papers page |
| `create-payment-order` / `verify-payment` | Subject subscriptions |
| `create-credit-order` / `verify-credit-payment` | AI search credit packs |
| `razorpay-webhook` | Server-side payment confirmation |
| `handle-paper-upload` | Storage webhook when a PDF is uploaded |
| `parse-question-paper` | Extracts questions from PDF (called by upload handler) |

**Without Gemini:** syllabus search and model papers return errors.  
**Without Razorpay:** browsing free content still works; checkout fails.

### 7d. Storage webhook (paper ingestion)

Dashboard → **Storage** → `question-papers` → **Webhooks** → on `OBJECT_CREATED` → invoke `handle-paper-upload`.

Folder layout for uploads:

```
<university_short_name>/<program_code>/<branch_code>/<subject_code>/anything.pdf
```

Example: `VTU/BE/CSE/CN/paper.pdf` → subject canonical name `BE-CN`.

---

## Step 8 — Run the development server

```bash
npm run dev
```

Open **http://localhost:5173**.

| Command | Purpose |
|---------|---------|
| `npm run dev` | Hot-reload development |
| `npm run build` | Production bundle → `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | ESLint |

---

## Step 9 — First login and admin access

1. Open `/sign-in` → **Continue with Google**.
2. Complete **My details** (university, program, branch, college) when prompted — required before most pages work.
3. Select a **subject** from the filter bar at the top.

### Make yourself an admin

In SQL Editor:

```sql
UPDATE public.app_user
SET is_admin = true
WHERE id = auth.uid();  -- run while logged in as yourself in SQL editor won't work with auth.uid()

-- Instead, use your user UUID from Authentication → Users:
UPDATE public.app_user
SET is_admin = true
WHERE id = 'YOUR_AUTH_USER_UUID';
```

Admins get `/admin/pricing`, `/admin/users`, `/admin/settings`, etc. On **Admin → Users**, admins can add search credits to an individual account or grant the same amount to all existing accounts. The updated `admin_grant_search_credits` RPC in `supabase/schema/02_permissions.sql` must be applied to an existing database before using these controls.

---

## Step 10 — Getting question data

The app needs rows in `university`, `program`, `branch`, `subject`, `topic`, `question`, `question_paper`, etc.

Typical path:

1. Ensure metadata exists (university/program/branch/subject) — often bootstrapped by scripts or admin tooling.
2. Upload PDFs to the `question-papers` bucket (triggers `handle-paper-upload` → `parse-question-paper`).
3. Questions appear on **Top Questions**, **Key Topics**, **Paper Archive**, etc.

Until content exists, list pages show empty states — that is expected.

---

## Feature checklist (what works when)

| Feature | Needs |
|---------|--------|
| Sign in | Google OAuth (Step 4) |
| Browse pages / filters | Schema (Step 3) + profile + subject data |
| Star questions | `user_bookmark` table (in schema) |
| Units & Modules AI | `syllabus-search` deployed + `GEMINI_API_KEY` + credits |
| Model papers | `generate-model-papers` + Gemini |
| Subscriptions | Razorpay secrets + edge functions |
| Admin paywall caps | `paywall_settings` table (in schema) + admin user |

---

## Troubleshooting

| Symptom | Likely cause |
|---------|----------------|
| Blank page / Supabase errors in console | Missing or wrong `.env` values |
| Google sign-in redirects then fails | Redirect URL not whitelisted in Supabase or Google Console |
| “Failed to send request to edge function” | Function not deployed, or cold start — retry; check function logs in dashboard |
| RLS / permission denied | `02_permissions.sql` not applied, or querying as wrong user |
| No questions for a subject | No ingested papers / metadata for that subject |
| AI search says subject mismatch | Working as designed — paste matches a different subject than selected |

**Logs:** Supabase Dashboard → **Edge Functions** → select function → **Logs**.

---

## Project layout (useful paths)

```
smart-score/
├── src/                    React app (pages, components, Redux API)
├── supabase/
│   ├── schema/
│   │   ├── 01_schema.sql   Database structure
│   │   └── 02_permissions.sql  RLS + grants
│   └── functions/          Edge functions (TypeScript / Deno)
├── .env.example            Template for local env
└── package.json
```

---

## Production deploy (brief)

1. `npm run build` → host `dist/` on any static host (Vercel, Netlify, S3, …).
2. Set the same `VITE_*` env vars in the host’s build settings.
3. Update Supabase **Site URL** and **Redirect URLs** to your production domain.
4. Edge functions and database stay on Supabase — no separate backend server required.

---

## Security reminder

- Commit **`.env.example`**, not `.env` with real keys.
- Use the **publishable/anon** key in the frontend only.
- Keep **service_role** and **Gemini/Razorpay** secrets in Supabase function secrets only.
