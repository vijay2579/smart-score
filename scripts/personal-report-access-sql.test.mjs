import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const owner = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const admin = "00000000-0000-4000-8000-000000000003";
const subject = "00000000-0000-4000-8000-000000000010";
const freeSubject = "00000000-0000-4000-8000-000000000011";
const report = "00000000-0000-4000-8000-000000000020";
const otherReport = "00000000-0000-4000-8000-000000000021";
const expiredReport = "00000000-0000-4000-8000-000000000022";
const sharedExpiredReport = "00000000-0000-4000-8000-000000000023";
const deleteReport = "00000000-0000-4000-8000-000000000025";
const questionIds = Array.from(
  { length: 10 },
  (_, index) => `00000000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`,
);
const migrationUrl = new URL(
  "../supabase/migrations/20261230160000_personal_report_access.sql",
  import.meta.url,
);

function questions() {
  return [
    { id: questionIds[0], question_text: "duplicate first", marks: 2 },
    { id: questionIds[0], question_text: "duplicate second", marks: 2 },
    { id: questionIds[1], question_text: "Question 2", marks: 3, topic_id: subject },
    { id: "", question_text: "invalid id" },
    ...questionIds.slice(2).map((id, index) => ({
      id,
      question_text: `Question ${index + 3}`,
      marks: 2 + (index % 3),
      topic_id: subject,
      topic_name: `Topic ${index + 1}`,
      occurrence_count: index + 1,
      question_type: "Short answer",
      hidden_answer: `do not return ${index}`,
    })),
  ];
}

async function setSession(db, role, uid = null) {
  await db.exec("RESET ROLE");
  await db.exec(`SET ROLE ${role}`);
  await db.query(
    "SELECT set_config('request.jwt.claim.role', $1, false), set_config('request.jwt.claim.sub', $2, false)",
    [role, uid ?? ""],
  );
}

async function one(db, sql, params = []) {
  const result = await db.query(sql, params);
  return result.rows[0] ?? null;
}

async function detail(db, id) {
  return one(db, "SELECT public.get_my_syllabus_search_report($1) AS data", [id]);
}

async function list(db) {
  return db.query(
    "SELECT public.get_my_syllabus_search_reports($1, $2) AS data",
    [100, 0],
  );
}

test("personal report access migration enforces owner/payment projection boundaries", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      ALTER ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;

      CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE
      AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text
      LANGUAGE sql STABLE
      AS $$ SELECT current_setting('request.jwt.claim.role', true) $$;

      CREATE TABLE public.app_user (
        id uuid PRIMARY KEY,
        is_admin boolean NOT NULL DEFAULT false
      );
      CREATE FUNCTION public.is_admin_user() RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
      AS $$ SELECT COALESCE((SELECT is_admin FROM public.app_user WHERE id = auth.uid()), false) $$;

      CREATE TABLE public.paywall_settings (
        id smallint PRIMARY KEY,
        payments_enabled boolean
      );
      CREATE TABLE public.subject_pricing (
        subject_id uuid PRIMARY KEY,
        is_active boolean,
        base_amount numeric,
        currency varchar,
        validity_days integer
      );
      CREATE TABLE public.subscription (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        subject_id uuid NOT NULL,
        status varchar NOT NULL,
        expires_at timestamp NOT NULL
      );
      CREATE TABLE public.syllabus_search_report (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        subject_id uuid NOT NULL,
        subject_name text NOT NULL,
        syllabus_text text NOT NULL DEFAULT 'fixture query',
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

      ALTER TABLE public.syllabus_search_report ENABLE ROW LEVEL SECURITY;
      CREATE POLICY own_active_syllabus_search_reports
        ON public.syllabus_search_report FOR SELECT TO public
        USING (auth.uid() = user_id AND is_active = true AND expires_at > now());
      CREATE POLICY service_writes_syllabus_search_reports
        ON public.syllabus_search_report FOR INSERT TO public
        WITH CHECK (auth.role() = 'service_role');
      CREATE POLICY service_updates_syllabus_search_reports
        ON public.syllabus_search_report FOR UPDATE TO public
        USING (auth.role() = 'service_role');

      -- Existing lifecycle controls are intentionally supplied by the prior
      -- report/share contract; the new migration must not make them depend on
      -- full-report SELECT eligibility.
      CREATE FUNCTION public.delete_my_syllabus_search_report(p_report_id uuid)
      RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
      AS $$
      BEGIN
        IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
        DELETE FROM public.syllabus_search_report
        WHERE id = p_report_id AND user_id = auth.uid();
        RETURN FOUND;
      END;
      $$;
      CREATE FUNCTION public.revoke_syllabus_search_share(p_report_id uuid)
      RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
      AS $$
      BEGIN
        IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
        UPDATE public.syllabus_search_report
        SET share_token = NULL, share_expires_at = NULL, updated_at = now()
        WHERE id = p_report_id AND user_id = auth.uid() AND share_token IS NOT NULL;
        RETURN FOUND;
      END;
      $$;

      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      GRANT SELECT ON public.syllabus_search_report, public.paywall_settings,
        public.subject_pricing, public.subscription, public.app_user
        TO anon, authenticated, service_role;
      GRANT INSERT, UPDATE, DELETE ON public.syllabus_search_report TO service_role;
      GRANT INSERT, UPDATE ON public.subscription TO service_role;
      GRANT UPDATE, DELETE ON public.paywall_settings TO service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.role() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.delete_my_syllabus_search_report(uuid) TO authenticated;
      GRANT EXECUTE ON FUNCTION public.revoke_syllabus_search_share(uuid) TO authenticated;
      GRANT EXECUTE ON FUNCTION public.is_admin_user() TO anon, authenticated, service_role;

      INSERT INTO public.app_user (id, is_admin) VALUES
        ('${owner}', false), ('${other}', false), ('${admin}', true);
      INSERT INTO public.paywall_settings (id, payments_enabled) VALUES (1, true);
      INSERT INTO public.subject_pricing (subject_id, is_active, base_amount, currency, validity_days)
        VALUES ('${subject}', true, 99, 'INR', 30);
      INSERT INTO public.subject_pricing (subject_id, is_active, base_amount, currency, validity_days)
        VALUES ('${freeSubject}', false, 0, 'INR', 0);

      CREATE TABLE public.paper_sentinel (id integer PRIMARY KEY, marker text NOT NULL);
      CREATE TABLE public.question_sentinel (id integer PRIMARY KEY, marker text NOT NULL);
      INSERT INTO public.paper_sentinel VALUES (1, 'paper-unchanged');
      INSERT INTO public.question_sentinel VALUES (1, 'question-unchanged');
    `);

    const now = "2099-01-01T00:00:00Z";
    const past = "2000-01-01T00:00:00Z";
    const fixtureQuestions = JSON.stringify(questions());
    const privateAi = JSON.stringify({
      headline: "Fixture full report",
      summary: "Safe summary",
      scoreOutlook: "strong",
      questionPriorities: [{ questionId: questionIds[0], tier: "high", reason: "safe priority" }],
      priorityTopics: [{ topic: "Routing", reason: "safe topic", focus: "revise" }],
      prompt: "private query copied from hidden list",
      hiddenPriorityText: "must not appear in preview",
    });
    await db.query(
      `INSERT INTO public.syllabus_search_report
        (id, user_id, subject_id, subject_name, question_count, questions, ai_report, headline, expires_at, share_token, share_expires_at)
       VALUES
        ($1, $2, $3, 'Priced subject', 10, $4::jsonb, $5::jsonb, 'Fixture full report', $6::timestamptz, null, null),
        ($7, $8, $3, 'Other owner report', 10, $4::jsonb, $5::jsonb, 'Other report', $6::timestamptz, null, null),
        ($9, $2, $3, 'Expired report', 10, $4::jsonb, $5::jsonb, 'Expired', $10::timestamptz, null, null),
        ($11, $2, $3, 'Permanent shared report', 10, $4::jsonb, $5::jsonb, 'Shared', $10::timestamptz, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', null),
        ($12, $2, $3, 'Delete fixture', 10, $4::jsonb, $5::jsonb, 'Delete', $6::timestamptz, null, null)`,
      [report, owner, subject, fixtureQuestions, privateAi, now, otherReport, other, expiredReport, past, sharedExpiredReport, deleteReport],
    );

    const paperBefore = await one(db, "SELECT id, marker FROM public.paper_sentinel LIMIT 1");
    const questionBefore = await one(db, "SELECT id, marker FROM public.question_sentinel LIMIT 1");
    await db.exec(await readFile(migrationUrl, "utf8"));
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.paper_sentinel LIMIT 1"), paperBefore);
    assert.deepEqual(await one(db, "SELECT id, marker FROM public.question_sentinel LIMIT 1"), questionBefore);

    // Unpaid priced owner receives exactly six distinct real questions and no
    // hidden analytics/query payload.  The duplicate and malformed rows do
    // not consume preview slots.
    await setSession(db, "authenticated", owner);
    let result = (await detail(db, report)).data;
    assert.equal(result.preview_locked, true);
    assert.equal(result.payments_enabled, true);
    assert.equal(result.subscription_required, true);
    assert.equal(result.total_questions, 10);
    assert.equal(result.returned_questions, 6);
    assert.equal(result.questions.length, 6);
    assert.equal(new Set(result.questions.map((q) => q.id)).size, 6);
    assert.equal(result.ai_report, null);
    assert.equal(JSON.stringify(result).includes("private query"), false);
    assert.equal(JSON.stringify(result).includes("hiddenPriorityText"), false);
    assert.equal(Object.hasOwn(result.questions[0], "hidden_answer"), false);

    // A spoofed account ID is not an authority: the other owner cannot read
    // the report even though the report ID is valid.
    await setSession(db, "authenticated", other);
    assert.equal((await detail(db, report)).data, null);
    const otherList = await list(db);
    assert.equal(otherList.rows.length, 1);
    assert.equal(otherList.rows[0].data.subject_name, "Other owner report");
    assert.equal(Object.hasOwn(otherList.rows[0].data, "ai_report"), false);
    assert.equal(Object.hasOwn(otherList.rows[0].data, "questions"), false);

    // Raw SELECT cannot bypass the unpaid preview policy.
    await setSession(db, "authenticated", owner);
    assert.equal(
      (await db.query("SELECT id FROM public.syllabus_search_report WHERE id = $1", [report])).rows.length,
      0,
    );

    // A verified active subscription grants full own access and safe AI
    // allowlisting still removes prompt/internal keys.
    await setSession(db, "service_role");
    await db.query(
      `INSERT INTO public.subscription (id, user_id, subject_id, status, expires_at)
       VALUES ('00000000-0000-4000-8000-000000000099', $1, $2, 'active', '2099-01-01')`,
      [owner, subject],
    );
    await setSession(db, "authenticated", owner);
    result = (await detail(db, report)).data;
    assert.equal(result.preview_locked, false);
    assert.equal(result.full_access, true);
    assert.equal(result.returned_questions, 10);
    assert.equal(result.ai_report.summary, "Safe summary");
    assert.equal(Object.hasOwn(result.ai_report, "prompt"), false);

    // Expired/revoked entitlement returns to the six-question preview.
    await setSession(db, "service_role");
    await db.query("UPDATE public.subscription SET expires_at = '2000-01-01' WHERE user_id = $1", [owner]);
    await setSession(db, "authenticated", owner);
    result = (await detail(db, report)).data;
    assert.equal(result.preview_locked, true);
    assert.equal(result.returned_questions, 6);

    // Payments OFF grants full own access without a subscription or credit RPC.
    await setSession(db, "service_role");
    await db.query("UPDATE public.paywall_settings SET payments_enabled = false WHERE id = 1");
    await setSession(db, "authenticated", owner);
    result = (await detail(db, report)).data;
    assert.equal(result.payments_enabled, false);
    assert.equal(result.preview_locked, false);
    assert.equal(result.returned_questions, 10);

    // An unpriced subject remains free under existing semantics, even while
    // the master switch is ON.
    await setSession(db, "service_role");
    await db.query(
      `INSERT INTO public.syllabus_search_report
        (id, user_id, subject_id, subject_name, question_count, questions, ai_report, headline, expires_at)
       VALUES ($1, $2, $3, 'Free subject', 10, $4::jsonb, $5::jsonb, 'Free', $6::timestamptz)`,
      ["00000000-0000-4000-8000-000000000024", owner, freeSubject, fixtureQuestions, privateAi, now],
    );
    await db.query("UPDATE public.paywall_settings SET payments_enabled = true WHERE id = 1");
    await setSession(db, "authenticated", owner);
    result = (await detail(db, "00000000-0000-4000-8000-000000000024")).data;
    assert.equal(result.preview_locked, false);
    assert.equal(result.subject_priced, false);
    assert.equal(result.returned_questions, 10);

    // Missing master settings fail closed for an actively priced subject.
    await setSession(db, "service_role");
    await db.query("DELETE FROM public.paywall_settings WHERE id = 1");
    await setSession(db, "authenticated", owner);
    result = (await detail(db, report)).data;
    assert.equal(result.payments_enabled, true);
    assert.equal(result.preview_locked, true);

    // Owner deletion remains available while the report is payment-locked;
    // it does not require a full-report SELECT entitlement.
    assert.equal(
      (await one(db, "SELECT public.delete_my_syllabus_search_report($1) AS deleted", [deleteReport])).deleted,
      true,
    );
    await setSession(db, "service_role");
    assert.equal(
      await one(db, "SELECT id FROM public.syllabus_search_report WHERE id = $1", [deleteReport]),
      null,
    );
    await setSession(db, "authenticated", owner);

    // Active permanent sharing preserves owner availability beyond 30 days;
    // an unshared expired report remains unavailable.
    assert.equal((await detail(db, expiredReport)).data, null);
    result = (await detail(db, sharedExpiredReport)).data;
    assert.equal(result.kept_while_shared, true);
    assert.equal(result.preview_locked, true);
    assert.equal(
      (await one(db, "SELECT public.revoke_syllabus_search_share($1) AS revoked", [sharedExpiredReport])).revoked,
      true,
    );
    assert.equal((await detail(db, sharedExpiredReport)).data, null);

    // Existing administrator authorization grants full access without a
    // subscription, but does not widen ownership to another account.
    await setSession(db, "authenticated", admin);
    assert.equal((await detail(db, report)).data, null);
    await setSession(db, "service_role");
    await db.query("UPDATE public.syllabus_search_report SET user_id = $1 WHERE id = $2", [admin, report]);
    await setSession(db, "authenticated", admin);
    result = (await detail(db, report)).data;
    assert.equal(result.is_admin, true);
    assert.equal(result.full_access, true);
    assert.equal(result.returned_questions, 10);
  } finally {
    await db.close();
  }
});
