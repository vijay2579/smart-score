import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const adminId = "00000000-0000-4000-8000-000000000001";
const studentId = "00000000-0000-4000-8000-000000000002";
const migrationUrl = new URL("../supabase/migrations/20261230153000_syllabus_report_access.sql", import.meta.url);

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

async function expectRejected(promise, pattern) {
  await assert.rejects(promise, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

test("syllabus report access defaults on, is publicly readable, and is admin-writable only", async () => {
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
      GRANT SELECT ON public.app_user, public.paper_sentinel, public.question_sentinel TO anon, authenticated, service_role;
      INSERT INTO public.app_user VALUES ('${adminId}', true), ('${studentId}', false);
      INSERT INTO public.paper_sentinel VALUES (1, 'paper-unchanged');
      INSERT INTO public.question_sentinel VALUES (1, 'question-unchanged');
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated;
    `);

    await db.exec(await readFile(migrationUrl, "utf8"));

    const defaults = await one(db, `SELECT id, signin_required, updated_at IS NOT NULL AS has_updated_at
      FROM public.syllabus_report_access WHERE id = 1 LIMIT 1`);
    assert.equal(defaults.id, 1);
    assert.equal(defaults.signin_required, true);
    assert.equal(defaults.has_updated_at, true);

    const grants = await one(db, `SELECT
      has_table_privilege('anon', 'public.syllabus_report_access', 'SELECT') AS anon_select,
      has_table_privilege('anon', 'public.syllabus_report_access', 'INSERT') AS anon_insert,
      has_table_privilege('authenticated', 'public.syllabus_report_access', 'UPDATE') AS authenticated_update,
      has_table_privilege('authenticated', 'public.syllabus_report_access', 'TRUNCATE') AS authenticated_truncate,
      has_function_privilege('anon', 'public.save_syllabus_report_access(boolean)', 'EXECUTE') AS anon_save,
      has_function_privilege('authenticated', 'public.save_syllabus_report_access(boolean)', 'EXECUTE') AS authenticated_save`);
    assert.deepEqual(grants, {
      anon_select: true,
      anon_insert: false,
      authenticated_update: false,
      authenticated_truncate: false,
      anon_save: false,
      authenticated_save: true,
    });

    await setSession(db, "anon");
    assert.deepEqual(await one(db, "SELECT id, signin_required FROM public.syllabus_report_access WHERE id = 1 LIMIT 1"), { id: 1, signin_required: true });
    await expectRejected(db.query("INSERT INTO public.syllabus_report_access (id, signin_required) VALUES (2, false)"), /permission denied|row-level security/i);
    await expectRejected(db.query("UPDATE public.syllabus_report_access SET signin_required = false WHERE id = 1"), /permission denied|row-level security/i);
    await expectRejected(db.query("TRUNCATE public.syllabus_report_access"), /permission denied/i);
    await expectRejected(db.query("SELECT * FROM public.save_syllabus_report_access(false)"), /permission denied/i);

    await setSession(db, "authenticated", studentId);
    await expectRejected(db.query("UPDATE public.syllabus_report_access SET signin_required = false WHERE id = 1"), /permission denied|row-level security/i);
    await expectRejected(db.query("SELECT * FROM public.save_syllabus_report_access(false)"), /administrator access required/i);

    await setSession(db, "authenticated", adminId);
    const savedOff = await db.query("SELECT id, signin_required FROM public.save_syllabus_report_access(false)");
    assert.deepEqual(savedOff.rows, [{ id: 1, signin_required: false }]);
    assert.equal((await one(db, "SELECT signin_required FROM public.syllabus_report_access WHERE id = 1 LIMIT 1")).signin_required, false);
    const savedOn = await db.query("SELECT id, signin_required FROM public.save_syllabus_report_access(true)");
    assert.deepEqual(savedOn.rows, [{ id: 1, signin_required: true }]);

    // A malformed/null save is rejected atomically and leaves the setting and
    // corpus-adjacent sentinels unchanged.
    await expectRejected(db.query("SELECT * FROM public.save_syllabus_report_access(NULL::boolean)"), /non-null boolean/i);
    assert.equal((await one(db, "SELECT signin_required FROM public.syllabus_report_access WHERE id = 1 LIMIT 1")).signin_required, true);
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.paper_sentinel WHERE id = 1 LIMIT 1"), { id: 1, marker: "paper-unchanged" });
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.question_sentinel WHERE id = 1 LIMIT 1"), { id: 1, marker: "question-unchanged" });

    await setSession(db, "authenticated", studentId);
    await expectRejected(db.query("TRUNCATE public.syllabus_report_access"), /permission denied/i);
    assert.equal((await one(db, "SELECT COUNT(*)::integer AS count FROM public.syllabus_report_access LIMIT 1")).count, 1);
  } finally {
    await db.close();
  }
});
