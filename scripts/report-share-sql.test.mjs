import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const userOne = "00000000-0000-4000-8000-000000000001";
const userTwo = "00000000-0000-4000-8000-000000000002";
const subjectId = "00000000-0000-4000-8000-000000000010";
const freshReportId = "00000000-0000-4000-8000-000000000011";
const revokeReportId = "00000000-0000-4000-8000-000000000012";
const oldPermanentReportId = "00000000-0000-4000-8000-000000000013";
const legacyReportId = "00000000-0000-4000-8000-000000000014";
const oldLegacyToken = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const permanentToken = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const paperSentinelId = "00000000-0000-4000-8000-000000000020";
const questionSentinelId = "00000000-0000-4000-8000-000000000021";
const topicIds = [
  "00000000-0000-4000-8000-000000000101",
  "00000000-0000-4000-8000-000000000102",
  "00000000-0000-4000-8000-000000000103",
];

const questionIds = Array.from(
  { length: 9 },
  (_, index) => `00000000-0000-4000-8000-${String(200 + index).padStart(12, "0")}`,
);

function questionFixture() {
  return questionIds.map((id, index) => ({
    id,
    question_text: `Fixture question ${index + 1}`,
    marks: (index % 3) + 2,
    topic_id: topicIds[Math.floor(index / 3)],
    occurrence_count: index + 1,
  }));
}

const questions = questionFixture();
const migrationUrl = new URL(
  "../supabase/migrations/20261230133254_report_share_links_no_expiry.sql",
  import.meta.url,
);

async function setSession(db, role, uid = null) {
  await db.exec("RESET ROLE");
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.role', $1, false), set_config('request.jwt.claim.sub', $2, false)", [
    role,
    uid ?? "",
  ]);
}

async function selectOne(db, text, params = []) {
  const result = await db.query(text, params);
  return result.rows[0] ?? null;
}

async function expectRejected(promise, message) {
  await assert.rejects(promise, (error) => {
    assert.match(String(error?.message ?? error), new RegExp(message, "i"));
    return true;
  });
}

test("report-share no-expiry migration runs against real PGlite RPCs and RLS", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      ALTER ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;

      -- PGlite does not ship pgcrypto, but the migration deliberately uses
      -- PostgreSQL 13+'s built-in gen_random_uuid() surface.
      CREATE FUNCTION public.gen_random_uuid() RETURNS uuid
      LANGUAGE sql VOLATILE
      AS $$ SELECT ('00000000-0000-4000-8000-' || substr(md5(clock_timestamp()::text || random()::text), 21, 12))::uuid $$;

      CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

      CREATE FUNCTION auth.role() RETURNS text
      LANGUAGE sql STABLE
      AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;

      CREATE TABLE public.app_user (
        id uuid PRIMARY KEY,
        full_name text,
        phone text,
        usn text,
        is_admin boolean NOT NULL DEFAULT false
      );

      CREATE FUNCTION public.is_admin_user() RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
      AS $$ SELECT COALESCE((SELECT is_admin FROM public.app_user WHERE id = auth.uid()), false) $$;

      CREATE TABLE public.topic (
        id uuid PRIMARY KEY,
        subject_id uuid NOT NULL,
        name text NOT NULL,
        unit_number smallint,
        is_active boolean NOT NULL DEFAULT true
      );

      CREATE TABLE public.syllabus_search_report (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        subject_id uuid NOT NULL,
        subject_name text NOT NULL,
        syllabus_text text NOT NULL DEFAULT 'fixture syllabus',
        extracted_topics text[] NOT NULL DEFAULT '{}',
        extracted_keywords text[] NOT NULL DEFAULT '{}',
        question_count integer NOT NULL DEFAULT 0,
        questions jsonb NOT NULL DEFAULT '[]'::jsonb,
        ai_report jsonb,
        headline text,
        model_used text,
        is_active boolean NOT NULL DEFAULT true,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        share_token text,
        share_expires_at timestamptz
      );

      CREATE TABLE public.report_share_settings (
        id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        enabled boolean NOT NULL DEFAULT true,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      INSERT INTO public.report_share_settings (id, enabled) VALUES (1, true);

      CREATE TABLE public.paper_sentinel (
        id uuid PRIMARY KEY,
        marker text NOT NULL
      );
      CREATE TABLE public.question_sentinel (
        id uuid PRIMARY KEY,
        marker text NOT NULL
      );

      ALTER TABLE public.syllabus_search_report ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own_active_syllabus_search_reports
        ON public.syllabus_search_report
        FOR SELECT
        TO public
        USING (
          auth.uid() = user_id
          AND is_active = true
          AND expires_at > now()
        );

      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      GRANT SELECT ON public.syllabus_search_report, public.topic, public.app_user TO anon, authenticated, service_role;
      GRANT INSERT, UPDATE, DELETE ON public.syllabus_search_report TO service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.role() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.is_admin_user() TO anon, authenticated, service_role;
    `);

    await db.query("INSERT INTO public.paper_sentinel VALUES ($1, 'paper-unchanged')", [paperSentinelId]);
    await db.query("INSERT INTO public.question_sentinel VALUES ($1, 'question-unchanged')", [questionSentinelId]);

    await db.query(
      `INSERT INTO public.app_user (id, full_name, phone, usn, is_admin)
       VALUES ($1, 'Fixture owner', '9000000001', 'USN001', false),
              ($2, 'Fixture other', '9000000002', 'USN002', false)`,
      [userOne, userTwo],
    );
    await db.query(
      `INSERT INTO public.topic (id, subject_id, name, unit_number)
       VALUES ($1, $4, 'Unit 1', 1), ($2, $4, 'Unit 2', 2), ($3, $4, 'Unit 3', 3)`,
      [...topicIds, subjectId],
    );

    const future = "2099-01-01T00:00:00Z";
    const past = "2000-01-01T00:00:00Z";
    await db.query(
      `INSERT INTO public.syllabus_search_report
        (id, user_id, subject_id, subject_name, question_count, questions, headline, is_active, expires_at, share_token, share_expires_at)
       VALUES
        ($1, $5, $7, 'Fixture subject', 9, $8::jsonb, 'Fresh fixture report', true, $11::timestamptz, null, null),
        ($2, $5, $7, 'Fixture subject', 9, $8::jsonb, 'Revocation fixture report', true, $11::timestamptz, null, null),
        ($3, $5, $7, 'Fixture subject', 9, $8::jsonb, 'Old permanent fixture report', true, $12::timestamptz, $9, null),
        ($4, $6, $7, 'Fixture subject', 9, $8::jsonb, 'Legacy fixture report', true, $11::timestamptz, $10, $12::timestamptz)`,
      [freshReportId, revokeReportId, oldPermanentReportId, legacyReportId, userOne, userTwo, subjectId, JSON.stringify(questions), permanentToken, oldLegacyToken, future, past],
    );

    const paperBefore = await selectOne(db, "SELECT id, marker FROM public.paper_sentinel LIMIT 1");
    const questionBefore = await selectOne(db, "SELECT id, marker FROM public.question_sentinel LIMIT 1");
    const migration = await readFile(migrationUrl, "utf8");
    await db.exec(migration);

    assert.deepEqual(await selectOne(db, "SELECT id, marker FROM public.paper_sentinel LIMIT 1"), paperBefore);
    assert.deepEqual(await selectOne(db, "SELECT id, marker FROM public.question_sentinel LIMIT 1"), questionBefore);

    // A fresh owned, active report receives a 32-hex, non-expiring token.
    await setSession(db, "authenticated", userOne);
    const created = await selectOne(
      db,
      "SELECT public.create_syllabus_search_share($1) AS token",
      [freshReportId],
    );
    assert.match(created.token, /^[0-9a-f]{32}$/);
    const freshRow = await selectOne(
      db,
      "SELECT share_token, share_expires_at FROM public.syllabus_search_report WHERE id = $1 LIMIT 1",
      [freshReportId],
    );
    assert.equal(freshRow.share_token, created.token);
    assert.equal(freshRow.share_expires_at, null);

    // Re-sharing the same active report is stable (the SQL is row-locked).
    const reused = await selectOne(
      db,
      "SELECT public.create_syllabus_search_share($1) AS token",
      [freshReportId],
    );
    assert.equal(reused.token, created.token);

    // Authentication is required, and a different authenticated owner cannot share it.
    await setSession(db, "authenticated");
    await expectRejected(
      db.query("SELECT public.create_syllabus_search_share($1)", [freshReportId]),
      "Authentication required",
    );
    await setSession(db, "authenticated", userTwo);
    await expectRejected(
      db.query("SELECT public.create_syllabus_search_share($1)", [freshReportId]),
      "Report not found or expired",
    );

    // Strict token validation fails closed before any report lookup.
    await setSession(db, "anon");
    for (const malformed of [null, "", "a".repeat(31), "a".repeat(33), "g".repeat(32), `${created.token}/x`]) {
      const malformedResult = await selectOne(
        db,
        "SELECT public.get_shared_syllabus_report($1) AS report",
        [malformed],
      );
      assert.equal(malformedResult.report, null, `malformed token should return null: ${malformed}`);
    }

    // Signed-out visitors receive at most two questions per module; auth gets all.
    const anonPreview = await selectOne(
      db,
      "SELECT public.get_shared_syllabus_report($1) AS report",
      [created.token],
    );
    assert.equal(anonPreview.report.locked, true);
    assert.equal(anonPreview.report.questions.length, 6);
    assert.deepEqual(
      anonPreview.report.questions.reduce((counts, question) => {
        counts[question.unit] = (counts[question.unit] ?? 0) + 1;
        return counts;
      }, {}),
      { 1: 2, 2: 2, 3: 2 },
    );

    await setSession(db, "authenticated", userTwo);
    const authenticatedView = await selectOne(
      db,
      "SELECT public.get_shared_syllabus_report($1) AS report",
      [created.token],
    );
    assert.equal(authenticatedView.report.locked, false);
    assert.equal(authenticatedView.report.questions.length, 9);

    // Once the normal report window has elapsed, the non-expiring share still works;
    // cleanup must leave that shared row active.
    await setSession(db, "service_role");
    await db.query(
      "UPDATE public.syllabus_search_report SET expires_at = '2000-01-01T00:00:00Z' WHERE id = $1",
      [freshReportId],
    );
    await setSession(db, "anon");
    const afterReportExpiry = await selectOne(
      db,
      "SELECT public.get_shared_syllabus_report($1) AS report",
      [created.token],
    );
    assert.equal(afterReportExpiry.report.report_id, freshReportId);
    await setSession(db, "authenticated", userOne);
    const preservedCount = await selectOne(
      db,
      "SELECT public.deactivate_expired_syllabus_search_reports() AS count",
    );
    assert.equal(Number(preservedCount.count), 0);
    assert.deepEqual(
      await selectOne(
        db,
        "SELECT is_active, share_token, share_expires_at FROM public.syllabus_search_report WHERE id = $1 LIMIT 1",
        [freshReportId],
      ),
      { is_active: true, share_token: created.token, share_expires_at: null },
    );

    // Revocation removes access, and cleanup then deactivates the expired unshared row.
    const revokeToken = await selectOne(
      db,
      "SELECT public.create_syllabus_search_share($1) AS token",
      [revokeReportId],
    );
    await setSession(db, "service_role");
    await db.query("UPDATE public.syllabus_search_report SET expires_at = '2000-01-01T00:00:00Z' WHERE id = $1", [revokeReportId]);
    await setSession(db, "authenticated", userOne);
    assert.equal(
      (await selectOne(db, "SELECT public.revoke_syllabus_search_share($1) AS revoked", [revokeReportId])).revoked,
      true,
    );
    await setSession(db, "anon");
    assert.equal(
      (await selectOne(db, "SELECT public.get_shared_syllabus_report($1) AS report", [revokeToken.token])).report,
      null,
    );
    await setSession(db, "authenticated", userOne);
    assert.equal(Number((await selectOne(db, "SELECT public.deactivate_expired_syllabus_search_reports() AS count")).count), 1);
    await setSession(db, "service_role");
    assert.deepEqual(
      await selectOne(db, "SELECT is_active, share_token FROM public.syllabus_search_report WHERE id = $1 LIMIT 1", [revokeReportId]),
      { is_active: false, share_token: null },
    );

    // An expired legacy share stays invalid; owner re-share creates a new token.
    await setSession(db, "anon");
    assert.equal(
      (await selectOne(db, "SELECT public.get_shared_syllabus_report($1) AS report", [oldLegacyToken])).report,
      null,
    );
    await setSession(db, "authenticated", userTwo);
    const renewed = await selectOne(
      db,
      "SELECT public.create_syllabus_search_share($1) AS token",
      [legacyReportId],
    );
    assert.match(renewed.token, /^[0-9a-f]{32}$/);
    assert.notEqual(renewed.token, oldLegacyToken);
    const renewedRow = await selectOne(
      db,
      "SELECT share_token, share_expires_at FROM public.syllabus_search_report WHERE id = $1 LIMIT 1",
      [legacyReportId],
    );
    assert.deepEqual(renewedRow, { share_token: renewed.token, share_expires_at: null });

    // The altered policy allows only the owner to see an old permanent-share row.
    await setSession(db, "authenticated", userOne);
    assert.equal(
      (await db.query(
        "SELECT id FROM public.syllabus_search_report WHERE id = $1",
        [freshReportId],
      )).rows.length,
      1,
    );
    assert.equal(
      (await db.query(
        "SELECT id FROM public.syllabus_search_report WHERE id = $1",
        [oldPermanentReportId],
      )).rows.length,
      1,
    );
    await setSession(db, "authenticated", userTwo);
    assert.equal(
      (await db.query(
        "SELECT id FROM public.syllabus_search_report WHERE id = $1",
        [oldPermanentReportId],
      )).rows.length,
      0,
    );
    await setSession(db, "anon");
    assert.equal(
      (await db.query(
        "SELECT id FROM public.syllabus_search_report WHERE id = $1",
        [oldPermanentReportId],
      )).rows.length,
      0,
    );

    // The pre-existing old permanent share is still public until explicitly revoked.
    const oldPermanentView = await selectOne(
      db,
      "SELECT public.get_shared_syllabus_report($1) AS report",
      [permanentToken],
    );
    assert.equal(oldPermanentView.report.report_id, oldPermanentReportId);
    assert.equal(oldPermanentView.report.share_expires_at, null);
  } finally {
    await db.close();
  }
});
