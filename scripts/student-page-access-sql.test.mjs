import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const adminId = "00000000-0000-4000-8000-000000000001";
const studentId = "00000000-0000-4000-8000-000000000002";
const migrationUrl = new URL("../supabase/migrations/20261230141000_student_page_access.sql", import.meta.url);
const grantsUrl = new URL("../supabase/migrations/20261230142600_student_page_access_explicit_grants.sql", import.meta.url);
const keys = [
  "dashboard", "mostAppeared", "predictionAnalysis", "mostTopics", "mostKeywords",
  "predicted", "browsePaper", "bookmarks", "syllabusSearch", "insights",
  "insightReport", "compareQuestionPaper", "vtuResults", "subscriptions", "details",
];

async function setSession(db, role, uid = null) {
  await db.exec("RESET ROLE");
  await db.exec(`SET ROLE ${role}`);
  await db.query(
    "SELECT set_config('request.jwt.claim.role', $1, false), set_config('request.jwt.claim.sub', $2, false)",
    [role, uid ?? ""],
  );
}

async function one(db, sql, params = []) {
  return (await db.query(sql, params)).rows[0] ?? null;
}

function settings(value = false) {
  return Object.fromEntries(keys.map((key) => [key, value]));
}

async function expectRejected(promise, pattern) {
  await assert.rejects(promise, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

test("student page access migration is isolated, public-readable, and admin-writable only", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      ALTER ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE public.app_user (id uuid PRIMARY KEY, is_admin boolean NOT NULL DEFAULT false);
      CREATE FUNCTION public.is_admin_user() RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
        AS $$ SELECT COALESCE((SELECT is_admin FROM public.app_user WHERE id = auth.uid()), false) $$;
      CREATE TABLE public.paper_sentinel (id integer PRIMARY KEY, marker text NOT NULL);
      CREATE TABLE public.question_sentinel (id integer PRIMARY KEY, marker text NOT NULL);
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.is_admin_user() TO anon, authenticated, service_role;
      GRANT SELECT ON public.paper_sentinel, public.question_sentinel TO anon, authenticated, service_role;
      INSERT INTO public.app_user VALUES ('${adminId}', true), ('${studentId}', false);
      INSERT INTO public.paper_sentinel VALUES (1, 'paper-unchanged');
      INSERT INTO public.question_sentinel VALUES (1, 'question-unchanged');
    `);

    // Match Supabase's direct browser-role defaults, not vanilla PostgreSQL alone.
    await db.exec(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
    `);
    await db.exec(await readFile(migrationUrl, "utf8"));
    const inherited = await one(db, `SELECT
      has_table_privilege('anon', 'public.student_page_access', 'TRUNCATE') AS truncate_allowed,
      has_function_privilege('anon', 'public.save_student_page_access(jsonb)', 'EXECUTE') AS save_allowed`);
    assert.deepEqual(inherited, { truncate_allowed: true, save_allowed: true });
    await db.exec(await readFile(grantsUrl, "utf8"));
    const hardened = await one(db, `SELECT
      has_table_privilege('anon', 'public.student_page_access', 'TRUNCATE') AS truncate_allowed,
      has_table_privilege('authenticated', 'public.student_page_access', 'UPDATE') AS direct_update_allowed,
      has_function_privilege('anon', 'public.save_student_page_access(jsonb)', 'EXECUTE') AS save_allowed`);
    assert.deepEqual(hardened, { truncate_allowed: false, direct_update_allowed: false, save_allowed: false });

    await setSession(db, "anon");
    const publicRows = await db.query(
      "SELECT page_key, login_required FROM public.student_page_access ORDER BY page_key LIMIT 20",
    );
    assert.equal(publicRows.rows.length, 15);
    assert.ok(publicRows.rows.every((row) => row.login_required === false));
    await expectRejected(
      db.query("INSERT INTO public.student_page_access (page_key) VALUES ('dashboard')"),
      /row-level security|permission denied/i,
    );
    await expectRejected(db.query("TRUNCATE public.student_page_access"), /permission denied/i);
    await expectRejected(
      db.query("SELECT * FROM public.save_student_page_access($1::jsonb)", [JSON.stringify(settings(true))]),
      /permission denied/i,
    );

    await setSession(db, "authenticated", studentId);
    await expectRejected(
      db.query("UPDATE public.student_page_access SET login_required = true WHERE page_key = 'dashboard'"),
      /row-level security|permission denied/i,
    );
    await expectRejected(
      db.query("SELECT * FROM public.save_student_page_access($1::jsonb)", [JSON.stringify(settings(true))]),
      /administrator access required/i,
    );

    await setSession(db, "authenticated", adminId);
    const saved = await db.query(
      "SELECT page_key, login_required FROM public.save_student_page_access($1::jsonb) ORDER BY page_key LIMIT 20",
      [JSON.stringify({ ...settings(false), dashboard: true, browsePaper: true })],
    );
    assert.equal(saved.rows.length, 15);
    assert.equal(saved.rows.find((row) => row.page_key === "dashboard").login_required, true);
    assert.equal(saved.rows.find((row) => row.page_key === "browsePaper").login_required, true);

    for (const malformed of [
      { ...settings(false), unknownPage: true },
      { ...settings(false), dashboard: "true" },
      { dashboard: false },
      null,
    ]) {
      await expectRejected(
        db.query("SELECT * FROM public.save_student_page_access($1::jsonb)", [JSON.stringify(malformed)]),
        /settings|page setting|boolean/i,
      );
    }

    // Existing corpus-adjacent sentinels are not touched by the migration/RPC.
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.paper_sentinel LIMIT 1"), { id: 1, marker: "paper-unchanged" });
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.question_sentinel LIMIT 1"), { id: 1, marker: "question-unchanged" });

    await setSession(db, "anon");
    const publicAfterSave = await db.query(
      "SELECT page_key, login_required FROM public.student_page_access WHERE page_key IN ('dashboard', 'browsePaper') ORDER BY page_key LIMIT 5",
    );
    assert.deepEqual(publicAfterSave.rows, [
      { page_key: "browsePaper", login_required: true },
      { page_key: "dashboard", login_required: true },
    ]);
  } finally {
    await db.close();
  }
});
