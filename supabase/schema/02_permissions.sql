-- ============================================================
-- Smart Score — full permissions, from scratch (grants + RLS)
--
-- Fresh install / full reset:
--   1. Run 01_schema.sql first
--   2. Run this file (02_permissions.sql)
-- in the Supabase SQL editor as postgres.
--
-- Existing live database (incremental update):
--   Re-run only the new grants/policies for objects added in 01_schema.sql.
--   New columns on tables already covered below (e.g. app_user) use
--   existing policies — no permission changes needed for those alone.
--
-- Contains: GRANTs, RLS policies, is_admin_user(), and app RPCs
-- (search credits: get_my_search_credits, consume_search_credit,
-- add_search_credits, admin_grant_search_credits,
-- complete_search_credit_order).
--
-- Keep this file in sync whenever grants, policies, or RPCs change.
-- ============================================================


-- ============================================================
-- (a) Schema-level USAGE
-- ============================================================
-- Schema-level USAGE has to be granted before any table-level grant
-- can take effect — without it every query fails with "permission
-- denied for schema public" (42501) no matter what table grants
-- exist below.
GRANT USAGE ON SCHEMA public TO postgres, service_role, authenticated;


-- ============================================================
-- (b) Service-role / postgres full access
-- ============================================================
-- postgres and service_role (used by Edge Functions for all
-- ingestion writes) need unrestricted access to every table —
-- RLS below only ever applies to `authenticated`/`anon`.
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- Sequences back BIGSERIAL/IDENTITY columns (e.g.
-- engineering_colleges.id, pricing_discount_tier.id) — granting
-- table access alone doesn't cover the sequence itself.
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Ensure any future table created later (via a new migration)
-- automatically inherits these same full grants for postgres/
-- service_role, without needing a matching GRANT statement every time.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;


-- ============================================================
-- (c) is_admin_user() helper
-- ============================================================
-- SECURITY DEFINER so it can read app_user.is_admin without depending
-- on (or recursing into) app_user's own RLS policies. Used below by
-- every admin-gated policy (pricing_discount_tier, subject_pricing
-- writes).
CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_admin FROM public.app_user WHERE id = auth.uid()), false);
$$;

GRANT EXECUTE ON FUNCTION public.is_admin_user() TO authenticated;


-- ============================================================
-- (d) Per-table GRANTs to `authenticated`
-- ============================================================

-- Academic-content catalog/question-bank tables. Read-only from the
-- client; all writes happen via the service-role-only ingestion RPCs.
GRANT SELECT ON public.university TO authenticated;
GRANT SELECT ON public.program TO authenticated;
GRANT SELECT ON public.branch TO authenticated;
GRANT SELECT ON public.engineering_colleges TO authenticated;
GRANT SELECT ON public.scheme TO authenticated;
GRANT SELECT ON public.subject TO authenticated;
GRANT SELECT ON public.subject_alias TO authenticated;
GRANT SELECT ON public.topic TO authenticated;
GRANT SELECT ON public.question TO authenticated;
GRANT SELECT ON public.question_paper TO authenticated;
GRANT SELECT ON public.paper_processing_issue TO authenticated;
GRANT SELECT ON public.question_appearance TO authenticated;
GRANT SELECT ON public.question_solution TO authenticated;

-- Read-only cache of AI-generated model papers, same as every other
-- content/catalog table — all writes happen via the service-role-
-- only generate-model-papers Edge Function.
GRANT SELECT ON public.model_question_paper TO authenticated;
GRANT SELECT ON public.prediction_retrospective_report TO authenticated;

-- Views are separate grantable objects from their underlying tables.
GRANT SELECT ON public.question_with_appearances TO authenticated;

-- Student profile (My details) — includes college_id and
-- college_other_name; both use existing own_profile RLS below.
GRANT SELECT, INSERT, UPDATE ON public.app_user TO authenticated;

-- Per-user tables — RLS (below) restricts rows to auth.uid(), but the
-- table-level grant still has to exist for those policies to ever be
-- reachable at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_bookmark TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_progress TO authenticated;
GRANT SELECT, INSERT ON public.content_report TO authenticated;
GRANT SELECT, INSERT ON public.user_app_rating TO authenticated;
GRANT SELECT, INSERT ON public.user_feedback TO authenticated;
GRANT SELECT, INSERT ON public.user_payment_query TO authenticated;
GRANT UPDATE (status) ON public.user_payment_query TO authenticated;
GRANT SELECT ON public.syllabus_search_report TO authenticated;
REVOKE ALL ON public.question_paper_comparison_report FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.question_paper_comparison_report TO service_role;

-- VTU results — reads via SECURITY DEFINER RPCs; direct table access
-- limited so peers can browse cached cards but only owners mutate.
GRANT SELECT ON public.student_result_profile TO authenticated;
GRANT SELECT ON public.student_result_semester TO authenticated;
GRANT SELECT ON public.student_result_subject TO authenticated;

-- user_device: no direct client writes — register_device()/
-- check_device_session() below (SECURITY DEFINER) are the only writers.
-- SELECT grant only matters for admins reading other users' rows (RLS:
-- own row + admin_read_all_user_devices).
GRANT SELECT ON public.user_device TO authenticated;

-- security_event: admin-only feed (RLS below) — no per-user policy at
-- all, this is never shown to the end user it's about.
GRANT SELECT ON public.security_event TO authenticated;

-- Students can see their own subscriptions/orders (RLS: own_subscriptions,
-- own_orders) but never write them directly — writes are service-role
-- only per the "service_writes_*" policies below.
GRANT SELECT ON public.subscription TO authenticated;
GRANT SELECT ON public.payment_order TO authenticated;

-- Per-subject breakdown of a (possibly multi-subject) payment_order —
-- readable by the owning student (RLS: own_order_items below) via the
-- same "service-role writes, student reads" split as payment_order
-- itself; no INSERT/UPDATE/DELETE grant since only the Edge Functions'
-- service-role client ever writes these rows.
GRANT SELECT ON public.payment_order_item TO authenticated;

-- subject_pricing is readable so pricing can be *displayed*; writes
-- are allowed at the grant level but restricted to admins via RLS
-- (is_admin_user()) below — the admin panel upserts these rows,
-- including the per-subject base_amount and validity_days an admin
-- types directly (there's no global rate table to derive them from).
GRANT SELECT, INSERT, UPDATE ON public.subject_pricing TO authenticated;
GRANT SELECT ON public.subject_pricing_defaults TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.subject_pricing_defaults TO authenticated;

-- pricing_discount_tier: every authenticated user can read the tier
-- ladder (the checkout modal needs it to preview "buy N subjects
-- together, save X%"); RLS below restricts writes to admins only.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_discount_tier TO authenticated;

-- paywall_settings: free-preview caps + payments master switch
-- (admin → Settings). Every signed-in user reads; admins upsert.
GRANT SELECT ON public.paywall_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.paywall_settings TO authenticated;

-- security_settings: registered-device login cap (admin → Settings).
GRANT SELECT ON public.security_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.security_settings TO authenticated;


-- ============================================================
-- (e) Row Level Security
-- ============================================================

-- ── Own-row tables ────────────────────────────────────────────
ALTER TABLE public.app_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_order_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_bookmark ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_app_rating ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_payment_query ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.syllabus_search_report ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_paper_comparison_report ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "own_profile" ON public.app_user;
CREATE POLICY "own_profile" ON public.app_user
  FOR ALL USING (auth.uid() = id);

-- Admins need to browse every student for the /admin/users console —
-- "own_profile" above only ever returns the caller's own row. Postgres
-- OR's multiple permissive policies for the same command together, so
-- this simply widens SELECT for admins without touching what a
-- regular student can read/write via "own_profile".
DROP POLICY IF EXISTS "admin_read_all_users" ON public.app_user;
CREATE POLICY "admin_read_all_users" ON public.app_user
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "own_orders" ON public.payment_order;
CREATE POLICY "own_orders" ON public.payment_order
  FOR SELECT USING (auth.uid() = user_id);

-- Admins need every order (not just their own) for the /admin/payments
-- console — same OR-with-existing-policy reasoning as
-- "admin_read_all_users" above.
DROP POLICY IF EXISTS "admin_read_all_orders" ON public.payment_order;
CREATE POLICY "admin_read_all_orders" ON public.payment_order
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "service_writes_orders" ON public.payment_order;
CREATE POLICY "service_writes_orders" ON public.payment_order
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

-- A student may only see the per-subject line items belonging to
-- their OWN orders — reached via a join back to payment_order rather
-- than a user_id column of its own (payment_order_item has no
-- user_id; ownership is always through its parent order).
DROP POLICY IF EXISTS "own_order_items" ON public.payment_order_item;
CREATE POLICY "own_order_items" ON public.payment_order_item
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.payment_order po
      WHERE po.id = payment_order_item.payment_order_id
        AND po.user_id = auth.uid()
    )
  );

-- Admins need every order's line items too (so /admin/payments can show
-- which subjects were in each order), regardless of whose order it is —
-- same OR-with-existing-policy reasoning as above.
DROP POLICY IF EXISTS "admin_read_all_order_items" ON public.payment_order_item;
CREATE POLICY "admin_read_all_order_items" ON public.payment_order_item
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "own_subscriptions" ON public.subscription;
CREATE POLICY "own_subscriptions" ON public.subscription
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "service_writes_subscriptions" ON public.subscription;
CREATE POLICY "service_writes_subscriptions" ON public.subscription
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "own_bookmarks" ON public.user_bookmark;
CREATE POLICY "own_bookmarks" ON public.user_bookmark
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_progress" ON public.user_progress;
CREATE POLICY "own_progress" ON public.user_progress
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_reports" ON public.content_report;
CREATE POLICY "own_reports" ON public.content_report
  FOR ALL USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_app_rating_select" ON public.user_app_rating;
CREATE POLICY "own_app_rating_select" ON public.user_app_rating
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_app_rating_insert" ON public.user_app_rating;
CREATE POLICY "own_app_rating_insert" ON public.user_app_rating
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_app_ratings" ON public.user_app_rating;
CREATE POLICY "admin_read_all_app_ratings" ON public.user_app_rating
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "own_feedback_select" ON public.user_feedback;
CREATE POLICY "own_feedback_select" ON public.user_feedback
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_feedback_insert" ON public.user_feedback;
CREATE POLICY "own_feedback_insert" ON public.user_feedback
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_feedback" ON public.user_feedback;
CREATE POLICY "admin_read_all_feedback" ON public.user_feedback
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "own_payment_query_select" ON public.user_payment_query;
CREATE POLICY "own_payment_query_select" ON public.user_payment_query
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_payment_query_insert" ON public.user_payment_query;
CREATE POLICY "own_payment_query_insert" ON public.user_payment_query
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_payment_queries" ON public.user_payment_query;
CREATE POLICY "admin_read_all_payment_queries" ON public.user_payment_query
  FOR SELECT USING (public.is_admin_user());

ALTER TABLE public.paper_processing_issue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_read_all_paper_processing_issues" ON public.paper_processing_issue;
CREATE POLICY "admin_read_all_paper_processing_issues" ON public.paper_processing_issue
  FOR SELECT USING (public.is_admin_user());

-- admin_fix_question_paper_scheme() below updates paper_processing_issue
-- (to stamp resolved_at) as SECURITY DEFINER, so it doesn't need its own
-- RLS UPDATE policy here — same pattern as is_admin_user() reading
-- app_user without an app_user RLS policy for that column.

-- user_device: a user can see their own registered devices (not
-- currently surfaced in the UI, but harmless/useful to allow); admins
-- can see everyone's, for the /admin/users "Devices" column. All writes
-- go through register_device()/admin_reset_user_devices() (SECURITY
-- DEFINER below), not direct client INSERT/UPDATE/DELETE — no policy
-- for those at all, so they're simply unreachable from the client.
ALTER TABLE public.user_device ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own_devices_select" ON public.user_device;
CREATE POLICY "own_devices_select" ON public.user_device
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_user_devices" ON public.user_device;
CREATE POLICY "admin_read_all_user_devices" ON public.user_device
  FOR SELECT USING (public.is_admin_user());

-- security_event: admin-only — this is a monitoring feed about users,
-- never a self-service log for the user it's about.
ALTER TABLE public.security_event ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_read_all_security_events" ON public.security_event;
CREATE POLICY "admin_read_all_security_events" ON public.security_event
  FOR SELECT USING (public.is_admin_user());

DROP POLICY IF EXISTS "admin_update_payment_query_status" ON public.user_payment_query;
CREATE POLICY "admin_update_payment_query_status" ON public.user_payment_query
  FOR UPDATE USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

-- Payment-help attachments use the private `payment-query-attachments` bucket.
-- Client uploads/downloads go through Edge Functions (service role) — do NOT
-- add storage.objects policies here; the SQL editor role cannot own that table.

-- Question figure images (`question-images` bucket): public read for inline
-- <img> URLs from getPublicUrl(). Uploads remain service_role only (edge fn).
DROP POLICY IF EXISTS "question_images_public_read" ON storage.objects;
CREATE POLICY "question_images_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'question-images');

-- Past-paper PDFs (`question-papers` bucket): public read for PdfViewerModal /
-- renderPdfFigureCrop. Uploads happen via Dashboard or storage webhook.
DROP POLICY IF EXISTS "question_papers_public_read" ON storage.objects;
CREATE POLICY "question_papers_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'question-papers');

DROP POLICY IF EXISTS "donation_qr_public_read" ON storage.objects;
CREATE POLICY "donation_qr_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'donation-qr');

DROP POLICY IF EXISTS "admin_manage_donation_qr_insert" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'donation-qr' AND public.is_admin_user());

DROP POLICY IF EXISTS "admin_manage_donation_qr_update" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'donation-qr' AND public.is_admin_user())
  WITH CHECK (bucket_id = 'donation-qr' AND public.is_admin_user());

DROP POLICY IF EXISTS "admin_manage_donation_qr_delete" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'donation-qr' AND public.is_admin_user());

-- admin_delete_question_paper/admin_delete_subject's callers follow up the
-- RPC with storage.remove() using the admin's own (authenticated) session —
-- without this policy that call silently fails RLS (a no-op the client
-- only logged, never surfaced), leaving the old PDF sitting at the exact
-- same storage_path. A "corrected re-upload" to that same path then either
-- gets served the leftover bytes again or doesn't re-fire a storage
-- webhook wired to OBJECT_CREATED only (overwrites are an UPDATE, not an
-- INSERT) — either way, extraction runs against the wrong (deleted)
-- paper's content. Scoped to admins only.
DROP POLICY IF EXISTS "admin_delete_question_papers" ON storage.objects;
CREATE POLICY "admin_delete_question_papers"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'question-papers' AND public.is_admin_user());

DROP POLICY IF EXISTS "own_active_syllabus_search_reports" ON public.syllabus_search_report;
CREATE POLICY "own_active_syllabus_search_reports" ON public.syllabus_search_report
  FOR SELECT USING (
    auth.uid() = user_id
    AND is_active = true
    AND expires_at > now()
  );

DROP POLICY IF EXISTS "service_writes_syllabus_search_reports" ON public.syllabus_search_report;
CREATE POLICY "service_writes_syllabus_search_reports" ON public.syllabus_search_report
  FOR INSERT WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "service_updates_syllabus_search_reports" ON public.syllabus_search_report;
CREATE POLICY "service_updates_syllabus_search_reports" ON public.syllabus_search_report
  FOR UPDATE USING (auth.role() = 'service_role');

CREATE OR REPLACE FUNCTION public.delete_my_syllabus_search_report(p_report_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  DELETE FROM public.syllabus_search_report
  WHERE id = p_report_id
    AND user_id = auth.uid();

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_syllabus_search_report(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_my_syllabus_search_report(UUID) TO authenticated;

-- ── Public catalog/content tables ───────────────────────────────
-- These are meant to be public catalog/content data (no student-
-- specific info) — but RLS ends up enabled on them anyway (whether
-- via a migration, the Supabase dashboard's default-on-create
-- behavior, or its security linter), and with zero policies defined,
-- every SELECT from `authenticated` silently returns "200 OK, []"
-- instead of an error — the GRANTs in (d) alone aren't enough. A
-- blanket "any authenticated user can read everything" policy is the
-- correct, permanent fix, regardless of why RLS ended up on.
ALTER TABLE public.university ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view universities" ON public.university;
CREATE POLICY "Authenticated users can view universities"
  ON public.university FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.program ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view programs" ON public.program;
CREATE POLICY "Authenticated users can view programs"
  ON public.program FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.branch ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view branches" ON public.branch;
CREATE POLICY "Authenticated users can view branches"
  ON public.branch FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.engineering_colleges ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view engineering colleges" ON public.engineering_colleges;
CREATE POLICY "Authenticated users can view engineering colleges"
  ON public.engineering_colleges FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.scheme ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view schemes" ON public.scheme;
CREATE POLICY "Authenticated users can view schemes"
  ON public.scheme FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subjects" ON public.subject;
CREATE POLICY "Authenticated users can view subjects"
  ON public.subject FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject_alias ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subject aliases" ON public.subject_alias;
CREATE POLICY "Authenticated users can view subject aliases"
  ON public.subject_alias FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.topic ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view topics" ON public.topic;
CREATE POLICY "Authenticated users can view topics"
  ON public.topic FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view questions" ON public.question;
CREATE POLICY "Authenticated users can view questions"
  ON public.question FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_paper ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question papers" ON public.question_paper;
CREATE POLICY "Authenticated users can view question papers"
  ON public.question_paper FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_appearance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question appearances" ON public.question_appearance;
CREATE POLICY "Authenticated users can view question appearances"
  ON public.question_appearance FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.question_solution ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view question solutions" ON public.question_solution;
CREATE POLICY "Authenticated users can view question solutions"
  ON public.question_solution FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.subject_pricing ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view subject pricing" ON public.subject_pricing;
CREATE POLICY "Authenticated users can view subject pricing"
  ON public.subject_pricing FOR SELECT
  TO authenticated
  USING (true);

-- model_question_paper: no user-specific data in this table (it's a
-- shared cache keyed only by subject), so every authenticated
-- student can read every row, including 'generating'/'failed' ones —
-- the UI uses that to avoid kicking off a duplicate Gemini call while
-- one is already in flight.
ALTER TABLE public.model_question_paper ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view model question papers" ON public.model_question_paper;
CREATE POLICY "Authenticated users can view model question papers"
  ON public.model_question_paper FOR SELECT
  TO authenticated
  USING (true);

ALTER TABLE public.prediction_retrospective_report ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view prediction retrospective reports" ON public.prediction_retrospective_report;
CREATE POLICY "Authenticated users can view prediction retrospective reports"
  ON public.prediction_retrospective_report FOR SELECT
  TO authenticated
  USING (true);

-- ── Multi-subject discount tier ladder ────────────────────────────
-- Readable by every authenticated student (the checkout modal reads
-- it directly to preview the discount for the subjects in the cart);
-- writes are gated to admins only.
ALTER TABLE public.pricing_discount_tier ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view discount tiers" ON public.pricing_discount_tier;
CREATE POLICY "Authenticated users can view discount tiers"
  ON public.pricing_discount_tier FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins insert discount tiers" ON public.pricing_discount_tier;
CREATE POLICY "Admins insert discount tiers"
  ON public.pricing_discount_tier FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Admins update discount tiers" ON public.pricing_discount_tier;
CREATE POLICY "Admins update discount tiers"
  ON public.pricing_discount_tier FOR UPDATE
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Admins delete discount tiers" ON public.pricing_discount_tier;
CREATE POLICY "Admins delete discount tiers"
  ON public.pricing_discount_tier FOR DELETE
  TO authenticated
  USING (public.is_admin_user());

-- subject_pricing already has a public SELECT policy above (every
-- student can see computed prices) — only the write side is gated
-- to admins here.
DROP POLICY IF EXISTS "Admins insert subject pricing" ON public.subject_pricing;
CREATE POLICY "Admins insert subject pricing"
  ON public.subject_pricing FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Admins update subject pricing" ON public.subject_pricing;
CREATE POLICY "Admins update subject pricing"
  ON public.subject_pricing FOR UPDATE
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

ALTER TABLE public.subject_pricing_defaults ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view pricing defaults" ON public.subject_pricing_defaults;
CREATE POLICY "Authenticated users can view pricing defaults"
  ON public.subject_pricing_defaults FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage pricing defaults" ON public.subject_pricing_defaults;
CREATE POLICY "Admins manage pricing defaults"
  ON public.subject_pricing_defaults FOR ALL
  TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());


-- ── Paywall / free-preview settings ───────────────────────────
-- Table: paywall_settings (see 01_schema.sql). Grants for
-- `authenticated` are in section (d) above. postgres/service_role
-- need an explicit grant when this table is added after the blanket
-- GRANT ALL ON ALL TABLES block at the top of this file.
GRANT ALL ON public.paywall_settings TO postgres, service_role;

ALTER TABLE public.paywall_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view paywall settings" ON public.paywall_settings;
CREATE POLICY "Anyone authenticated can view paywall settings"
  ON public.paywall_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage paywall settings" ON public.paywall_settings;
CREATE POLICY "Admins manage paywall settings"
  ON public.paywall_settings FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());


-- ── Security / login settings ─────────────────────────────────
GRANT ALL ON public.security_settings TO postgres, service_role;

ALTER TABLE public.security_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view security settings" ON public.security_settings;
CREATE POLICY "Anyone authenticated can view security settings"
  ON public.security_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage security settings" ON public.security_settings;
CREATE POLICY "Admins manage security settings"
  ON public.security_settings FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());


-- ── Syllabus-search credits ──────────────────────────────────
GRANT SELECT ON public.search_credit_pack TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.search_credit_pack TO authenticated;
GRANT SELECT ON public.search_credit_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.search_credit_settings TO authenticated;
GRANT SELECT ON public.user_search_credit TO authenticated;
GRANT SELECT ON public.search_credit_order TO authenticated;

ALTER TABLE public.search_credit_pack ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_credit_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_search_credit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_credit_order ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can view credit packs" ON public.search_credit_pack;
CREATE POLICY "Anyone authenticated can view credit packs"
  ON public.search_credit_pack FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage credit packs" ON public.search_credit_pack;
CREATE POLICY "Admins manage credit packs"
  ON public.search_credit_pack FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "Anyone authenticated can view credit settings" ON public.search_credit_settings;
CREATE POLICY "Anyone authenticated can view credit settings"
  ON public.search_credit_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Admins manage credit settings" ON public.search_credit_settings;
CREATE POLICY "Admins manage credit settings"
  ON public.search_credit_settings FOR ALL TO authenticated
  USING (public.is_admin_user())
  WITH CHECK (public.is_admin_user());

DROP POLICY IF EXISTS "own_search_credits" ON public.user_search_credit;
CREATE POLICY "own_search_credits"
  ON public.user_search_credit FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_credit_orders" ON public.search_credit_order;
CREATE POLICY "own_credit_orders"
  ON public.search_credit_order FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "admin_read_all_credit_orders" ON public.search_credit_order;
CREATE POLICY "admin_read_all_credit_orders"
  ON public.search_credit_order FOR SELECT TO authenticated
  USING (public.is_admin_user());

-- Returns JSON (not RETURNS TABLE) to avoid PL/pgSQL output-column
-- name shadowing, which can make balance/included_* come back as null.
CREATE OR REPLACE FUNCTION public.get_my_search_credits()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_paid BOOLEAN := false;
  v_limit INTEGER := 1;
  v_per_subject INTEGER := 5;
  v_balance INTEGER := 0;
  v_included_granted INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(au.is_admin, false) INTO v_is_admin
  FROM public.app_user au
  WHERE au.id = v_uid;

  SELECT
    COALESCE(s.credits_per_subject, 5),
    COALESCE(s.free_included_credits, 1)
  INTO v_per_subject, v_limit
  FROM public.search_credit_settings s
  WHERE s.id = 1;

  -- Settings row missing: keep declared defaults.
  IF v_per_subject IS NULL THEN v_per_subject := 5; END IF;
  IF v_limit IS NULL THEN v_limit := 1; END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.subscription s
    WHERE s.user_id = v_uid
      AND s.status = 'active'
      AND s.expires_at > now()
  ) INTO v_is_paid;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (v_uid, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT usc.balance, usc.included_granted
  INTO v_balance, v_included_granted
  FROM public.user_search_credit usc
  WHERE usc.user_id = v_uid
  FOR UPDATE;

  -- Free included searches (admin-configurable). Extra credits come
  -- from subject purchases (credits_per_subject each) and packs.
  IF v_included_granted < v_limit THEN
    UPDATE public.user_search_credit usc
    SET
      balance = usc.balance + (v_limit - usc.included_granted),
      included_granted = v_limit,
      updated_at = now()
    WHERE usc.user_id = v_uid
    RETURNING usc.balance, usc.included_granted
    INTO v_balance, v_included_granted;
  END IF;

  RETURN jsonb_build_object(
    'balance', COALESCE(v_balance, 0),
    'included_granted', COALESCE(v_included_granted, 0),
    'included_limit', v_limit,
    'credits_per_subject', v_per_subject,
    'is_paid_user', COALESCE(v_is_paid, false),
    'is_admin', v_is_admin
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_search_credits() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_search_credits() TO service_role;

CREATE OR REPLACE FUNCTION public.consume_search_credit()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_balance INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  PERFORM public.get_my_search_credits();

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = v_uid
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'balance', v_balance);
  END IF;

  RETURN jsonb_build_object('ok', false, 'balance', 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_search_credit() TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_search_credit() TO service_role;

-- Service-role consume by user id (edge functions). Avoids auth.uid()
-- issues when the invoker is not the end-user JWT role.
CREATE OR REPLACE FUNCTION public.consume_search_credit_for(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INTEGER;
  v_included_granted INTEGER;
  v_limit INTEGER := 1;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required';
  END IF;

  IF COALESCE((SELECT is_admin FROM public.app_user WHERE id = p_user_id), false) THEN
    RETURN jsonb_build_object('ok', true, 'balance', NULL);
  END IF;

  SELECT COALESCE(s.free_included_credits, 1) INTO v_limit
  FROM public.search_credit_settings s
  WHERE s.id = 1;
  IF v_limit IS NULL THEN v_limit := 1; END IF;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (p_user_id, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT usc.balance, usc.included_granted
  INTO v_balance, v_included_granted
  FROM public.user_search_credit usc
  WHERE usc.user_id = p_user_id
  FOR UPDATE;

  IF v_included_granted < v_limit THEN
    UPDATE public.user_search_credit usc
    SET
      balance = usc.balance + (v_limit - usc.included_granted),
      included_granted = v_limit,
      updated_at = now()
    WHERE usc.user_id = p_user_id
    RETURNING usc.balance, usc.included_granted
    INTO v_balance, v_included_granted;
  END IF;

  IF COALESCE(v_balance, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'balance', 0);
  END IF;

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = p_user_id
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'balance', v_balance);
  END IF;

  RETURN jsonb_build_object('ok', false, 'balance', 0);
END;
$$;

REVOKE ALL ON FUNCTION public.consume_search_credit_for(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consume_search_credit_for(UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.consume_search_credit_for(UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.save_question_paper_comparison(
  p_user_id UUID,
  p_paper_hash TEXT,
  p_report JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN;
  v_existing RECORD;
  v_consumed JSONB;
  v_report_id UUID;
  v_expires_at TIMESTAMPTZ := now() + INTERVAL '30 days';
BEGIN
  IF p_user_id IS NULL OR p_paper_hash IS NULL OR p_paper_hash !~ '^[a-f0-9]{64}$' OR p_report IS NULL THEN
    RAISE EXCEPTION 'user_id, a valid paper hash, and comparison report are required';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_paper_hash));

  SELECT COALESCE(u.is_admin, false)
  INTO v_is_admin
  FROM public.app_user u
  WHERE u.id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  IF NOT v_is_admin THEN
    SELECT r.id, r.result, r.expires_at
    INTO v_existing
    FROM public.question_paper_comparison_report r
    WHERE r.paper_hash = p_paper_hash
      AND r.expires_at > now()
    ORDER BY r.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'ok', true,
        'already_available', true,
        'report_id', v_existing.id,
        'report', v_existing.result,
        'expires_at', v_existing.expires_at
      );
    END IF;
  END IF;

  v_consumed := public.consume_search_credit_for(p_user_id);
  IF NOT COALESCE((v_consumed->>'ok')::BOOLEAN, false) THEN
    RETURN jsonb_build_object('ok', false, 'balance', COALESCE((v_consumed->>'balance')::INTEGER, 0));
  END IF;

  INSERT INTO public.question_paper_comparison_report (paper_hash, created_by, result, expires_at)
  VALUES (p_paper_hash, p_user_id, p_report, v_expires_at)
  RETURNING id INTO v_report_id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_available', false,
    'report_id', v_report_id,
    'report', p_report,
    'expires_at', v_expires_at,
    'balance', v_consumed->'balance'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_question_paper_comparison(UUID, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_question_paper_comparison(UUID, TEXT, JSONB) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.save_question_paper_comparison(UUID, TEXT, JSONB) TO service_role;

-- Atomically add credits to a user's balance (service role only).
CREATE OR REPLACE FUNCTION public.add_search_credits(p_user_id UUID, p_credits INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance INTEGER;
BEGIN
  IF p_user_id IS NULL OR p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'user_id and positive credits are required';
  END IF;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (p_user_id, p_credits, 0, now())
  ON CONFLICT (user_id) DO UPDATE
  SET
    balance = public.user_search_credit.balance + EXCLUDED.balance,
    updated_at = now()
  RETURNING public.user_search_credit.balance INTO v_balance;

  RETURN v_balance;
END;
$$;

REVOKE ALL ON FUNCTION public.add_search_credits(UUID, INTEGER) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_search_credits(UUID, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.add_search_credits(UUID, INTEGER) TO service_role;

-- Admin-only manual credit grants for one user or every existing account.
CREATE OR REPLACE FUNCTION public.admin_grant_search_credits(
  p_user_id UUID,
  p_credits INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affected_users INTEGER := 0;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can grant search credits.';
  END IF;

  IF p_credits IS NULL OR p_credits < 1 OR p_credits > 10000 THEN
    RAISE EXCEPTION 'Credits must be between 1 and 10000.';
  END IF;

  IF p_user_id IS NULL THEN
    INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
    SELECT au.id, p_credits, 0, now()
    FROM public.app_user au
    ON CONFLICT (user_id) DO UPDATE
    SET
      balance = public.user_search_credit.balance + EXCLUDED.balance,
      updated_at = now();
    GET DIAGNOSTICS v_affected_users = ROW_COUNT;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.app_user au WHERE au.id = p_user_id) THEN
      RAISE EXCEPTION 'User not found.';
    END IF;

    INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
    VALUES (p_user_id, p_credits, 0, now())
    ON CONFLICT (user_id) DO UPDATE
    SET
      balance = public.user_search_credit.balance + EXCLUDED.balance,
      updated_at = now();
    v_affected_users := 1;
  END IF;

  RETURN jsonb_build_object(
    'affected_users', v_affected_users,
    'credits_per_user', p_credits
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_grant_search_credits(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_grant_search_credits(UUID, INTEGER) TO authenticated;

-- Atomically mark a credit-pack order completed and add credits.
-- Used by verify-credit-payment (service role) so a crash between
-- "mark paid" and "add balance" cannot leave a completed order with
-- zero credits applied. Returns JSONB for a stable client shape.
CREATE OR REPLACE FUNCTION public.complete_search_credit_order(
  p_order_id UUID,
  p_user_id UUID,
  p_razorpay_order_id TEXT,
  p_razorpay_payment_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.search_credit_order%ROWTYPE;
  v_balance INTEGER := 0;
  v_credits_added INTEGER := 0;
BEGIN
  SELECT * INTO v_order
  FROM public.search_credit_order
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;

  IF v_order.user_id <> p_user_id THEN
    RAISE EXCEPTION 'Order does not belong to you';
  END IF;

  IF v_order.gateway_order_id IS DISTINCT FROM p_razorpay_order_id THEN
    RAISE EXCEPTION 'Order mismatch';
  END IF;

  -- Completed but credits never applied (older bug) — apply once.
  IF v_order.status = 'completed' THEN
    IF COALESCE(v_order.credits_applied, false) THEN
      SELECT usc.balance INTO v_balance
      FROM public.user_search_credit usc
      WHERE usc.user_id = p_user_id;

      RETURN jsonb_build_object(
        'credits_added', 0,
        'balance', COALESCE(v_balance, 0)
      );
    END IF;

    v_balance := public.add_search_credits(p_user_id, v_order.credits);
    UPDATE public.search_credit_order
    SET credits_applied = true, updated_at = now()
    WHERE id = p_order_id;

    RETURN jsonb_build_object(
      'credits_added', v_order.credits,
      'balance', v_balance
    );
  END IF;

  IF v_order.status <> 'pending' THEN
    RAISE EXCEPTION 'Order is not payable (status %)', v_order.status;
  END IF;

  UPDATE public.search_credit_order
  SET
    status = 'completed',
    amount_paid = amount_total,
    gateway_payment_id = p_razorpay_payment_id,
    updated_at = now()
  WHERE id = p_order_id
    AND status = 'pending';

  IF NOT FOUND THEN
    SELECT usc.balance INTO v_balance
    FROM public.user_search_credit usc
    WHERE usc.user_id = p_user_id;

    RETURN jsonb_build_object(
      'credits_added', 0,
      'balance', COALESCE(v_balance, 0)
    );
  END IF;

  v_credits_added := v_order.credits;
  v_balance := public.add_search_credits(p_user_id, v_credits_added);

  UPDATE public.search_credit_order
  SET credits_applied = true, updated_at = now()
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'credits_added', v_credits_added,
    'balance', v_balance
  );
END;
$$;

-- Only service-role edge functions should complete purchases.
REVOKE ALL ON FUNCTION public.complete_search_credit_order(UUID, UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_search_credit_order(UUID, UUID, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.complete_search_credit_order(UUID, UUID, TEXT, TEXT) TO service_role;

-- Marks expired Predicted Questions reports inactive so RLS hides them.
CREATE OR REPLACE FUNCTION public.deactivate_expired_syllabus_search_reports()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  UPDATE public.syllabus_search_report
  SET is_active = false, updated_at = now()
  WHERE is_active = true
    AND expires_at <= now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.deactivate_expired_syllabus_search_reports() TO authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_expired_syllabus_search_reports() TO service_role;

-- Dashboard onboarding preview: one canonical syllabus report readable by any
-- authenticated user (ignores owner and expiry for the fixed demo id).
CREATE OR REPLACE FUNCTION public.get_dashboard_preview_report()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.syllabus_search_report%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT *
  INTO v_row
  FROM public.syllabus_search_report r
  WHERE r.id = '64c29b13-72b4-423b-b93e-875bc19dbd57'::uuid
    AND r.is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'subject_id', v_row.subject_id,
    'subject_name', v_row.subject_name,
    'headline', COALESCE(v_row.headline, v_row.ai_report->>'headline'),
    'syllabus_text', v_row.syllabus_text,
    'extracted_topics', COALESCE(v_row.extracted_topics, ARRAY[]::text[]),
    'extracted_keywords', COALESCE(v_row.extracted_keywords, ARRAY[]::text[]),
    'question_count', v_row.question_count,
    'questions', COALESCE(v_row.questions, '[]'::jsonb),
    'ai_report', v_row.ai_report,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at,
    'model_used', v_row.model_used
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_dashboard_preview_report() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_dashboard_preview_report() TO service_role;

-- If the dashboard preview is empty, ensure the canonical row exists and stays active:
-- UPDATE public.syllabus_search_report
-- SET is_active = true, expires_at = '2099-01-01'::timestamptz
-- WHERE id = '64c29b13-72b4-423b-b93e-875bc19dbd57'::uuid;


-- ============================================================
-- (d.1) Per-question appearance counts scoped to a subject +
-- optional set of schemes
-- ============================================================
-- Backs the student-facing "Scheme" filter on Top Questions / Key
-- Topics / Keyword Trends: question.occurrence_count is a GLOBAL
-- count across every scheme a question has ever appeared under, so
-- ranking/filtering by a specific scheme (or set of schemes) needs a
-- scoped recount instead. Does the GROUP BY server-side rather than
-- shipping every question_appearance row (or a huge question-id
-- list) to the client for JS-side aggregation.
-- p_scheme_ids NULL (or empty) = no scheme restriction, i.e. behaves
-- like the unfiltered global count, just scoped to the subject.
CREATE OR REPLACE FUNCTION public.get_question_appearance_counts_by_scheme(
  p_subject_id UUID,
  p_scheme_ids UUID[] DEFAULT NULL
)
RETURNS TABLE(question_id UUID, appearance_count BIGINT)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT qa.question_id, COUNT(*)::BIGINT AS appearance_count
  FROM public.question_appearance qa
  JOIN public.question q ON q.id = qa.question_id
  JOIN public.topic t ON t.id = q.topic_id
  WHERE t.subject_id = p_subject_id
    AND (p_scheme_ids IS NULL OR array_length(p_scheme_ids, 1) IS NULL OR qa.scheme_id = ANY(p_scheme_ids))
  GROUP BY qa.question_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_question_appearance_counts_by_scheme(UUID, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_question_appearance_counts_by_scheme(UUID, UUID[]) TO service_role;


-- ============================================================
-- Prediction retrospective: marks/questions/topics coverage
-- ============================================================
-- Sort key for chronological paper ordering (year + first session month).
CREATE OR REPLACE FUNCTION public.paper_session_sort_key(p_year SMALLINT, p_session TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  WITH cleaned AS (
    SELECT lower(
      regexp_replace(
        split_part(regexp_replace(coalesce(p_session, ''), '[^A-Za-z/]', '', 'g'), '/', 1),
        '[^a-z]',
        '',
        'g'
      )
    ) AS first_token
  )
  SELECT (COALESCE(p_year, 0) * 100)
    + CASE (SELECT first_token FROM cleaned)
        WHEN 'jan' THEN 1 WHEN 'january' THEN 1
        WHEN 'feb' THEN 2 WHEN 'february' THEN 2
        WHEN 'mar' THEN 3 WHEN 'march' THEN 3
        WHEN 'apr' THEN 4 WHEN 'april' THEN 4
        WHEN 'may' THEN 5
        WHEN 'jun' THEN 6 WHEN 'june' THEN 6
        WHEN 'jul' THEN 7 WHEN 'july' THEN 7
        WHEN 'aug' THEN 8 WHEN 'august' THEN 8
        WHEN 'sep' THEN 9 WHEN 'september' THEN 9
        WHEN 'oct' THEN 10 WHEN 'october' THEN 10
        WHEN 'nov' THEN 11 WHEN 'november' THEN 11
        WHEN 'dec' THEN 12 WHEN 'december' THEN 12
        ELSE 6
      END;
$$;

-- Shared normalizer for cross-row repeat matching in prediction analysis.
CREATE OR REPLACE FUNCTION public.normalize_question_text(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT lower(trim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')));
$$;

-- Same identity rules as ingestion dedup: exact row, normalized wording, or
-- cosine similarity >= 0.93 when embeddings exist on both questions.
CREATE OR REPLACE FUNCTION public.questions_match_for_prediction(
  p_left_question_id UUID,
  p_right_question_id UUID,
  p_similarity_threshold NUMERIC DEFAULT 0.93
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    p_left_question_id = p_right_question_id
    OR (
      public.normalize_question_text(l.question_text) <> ''
      AND public.normalize_question_text(l.question_text)
        = public.normalize_question_text(r.question_text)
    )
    OR (
      l.embedding IS NOT NULL
      AND r.embedding IS NOT NULL
      AND (1 - (l.embedding <=> r.embedding)) >= p_similarity_threshold
    )
  FROM public.question l
  CROSS JOIN public.question r
  WHERE l.id = p_left_question_id
    AND r.id = p_right_question_id;
$$;

-- Uses only papers strictly before the latest sitting to rank top questions
-- and trending topics, then measures how much of the latest exam's marks /
-- questions / topics that pre-exam intelligence would already have covered.
-- Requires at least 4 completed papers before the latest one.
-- Exposed to PostgREST with exactly (uuid, uuid[]) — same shape the app
-- sends via supabase.rpc(). Limits are fixed inside the function body.
DROP FUNCTION IF EXISTS public.get_prediction_retrospective_analysis(UUID, UUID[], INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.get_prediction_retrospective_analysis(
  p_subject_id UUID,
  p_scheme_ids UUID[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_min_prior_papers CONSTANT INTEGER := 4;
  v_top_question_limit CONSTANT INTEGER := 20;
  v_top_topic_limit CONSTANT INTEGER := 5;
BEGIN
  RETURN COALESCE(
    (
      WITH alias_ids AS (
    SELECT sa.id
    FROM public.subject_alias sa
    WHERE sa.subject_id = p_subject_id
      AND (
        p_scheme_ids IS NULL
        OR array_length(p_scheme_ids, 1) IS NULL
        OR sa.scheme_id = ANY(p_scheme_ids)
      )
  ),
  papers AS (
    SELECT
      qp.id,
      qp.year,
      qp.session,
      qp.exam_variant,
      public.paper_session_sort_key(qp.year, qp.session) AS sort_key
    FROM public.question_paper qp
    WHERE qp.subject_alias_id IN (SELECT id FROM alias_ids)
      AND qp.processing_status = 'completed'
  ),
  ranked_papers AS (
    SELECT
      p.*,
      ROW_NUMBER() OVER (
        ORDER BY
          p.sort_key DESC,
          CASE WHEN p.exam_variant = 'REGULAR' THEN 0 ELSE 1 END,
          p.year DESC,
          p.id DESC
      )::INT AS recency_rank
    FROM papers p
  ),
  latest_paper AS (
    SELECT rp.id, rp.year, rp.session, rp.exam_variant, rp.sort_key
    FROM ranked_papers rp
    WHERE rp.recency_rank = 1
  ),
  -- Every completed paper except the latest sitting (same ordering as above).
  -- Do not compare sort_key alone: multiple papers can share year/session
  -- (variants, schemes) and would otherwise all look "contemporary" with 0 priors.
  prior_papers AS (
    SELECT rp.id, rp.year, rp.session, rp.exam_variant, rp.sort_key
    FROM ranked_papers rp
    WHERE rp.recency_rank > 1
  ),
  prior_counts AS (
    SELECT COUNT(*)::INT AS prior_paper_count FROM prior_papers
  ),
  appearance_base AS (
    SELECT
      qa.id AS appearance_id,
      qa.question_paper_id,
      qa.question_id,
      q.question_text,
      q.content,
      q.marks,
      q.question_type,
      q.topic_id,
      t.name AS topic_name
    FROM public.question_appearance qa
    JOIN public.question q ON q.id = qa.question_id
    JOIN public.topic t ON t.id = q.topic_id
    WHERE q.is_active = true
      AND t.subject_id = p_subject_id
      AND (
        p_scheme_ids IS NULL
        OR array_length(p_scheme_ids, 1) IS NULL
        OR qa.scheme_id = ANY(p_scheme_ids)
      )
  ),
  prior_appearances AS (
    SELECT ab.*
    FROM appearance_base ab
    JOIN prior_papers pp ON pp.id = ab.question_paper_id
  ),
  latest_appearances AS (
    SELECT ab.*
    FROM appearance_base ab
    JOIN latest_paper lp ON lp.id = ab.question_paper_id
  ),
  prior_question_stats AS (
    SELECT
      q.id AS question_id,
      q.question_text,
      q.content,
      q.marks,
      q.question_type,
      t.id AS topic_id,
      t.name AS topic_name,
      COUNT(*)::INT AS prior_appearance_count
    FROM prior_appearances pa
    JOIN public.question q ON q.id = pa.question_id
    JOIN public.topic t ON t.id = q.topic_id
    GROUP BY q.id, q.question_text, q.content, q.marks, q.question_type, t.id, t.name
  ),
  ranked_prior_questions AS (
    SELECT
      pqs.question_id,
      pqs.question_text,
      pqs.content,
      pqs.marks,
      pqs.question_type,
      pqs.topic_id,
      pqs.topic_name,
      pqs.prior_appearance_count,
      ROW_NUMBER() OVER (
        ORDER BY pqs.prior_appearance_count DESC, pqs.marks DESC NULLS LAST, pqs.question_text
      )::INT AS repeat_rank
    FROM prior_question_stats pqs
  ),
  predicted_questions AS (
    SELECT *
    FROM prior_question_stats
    ORDER BY prior_appearance_count DESC, marks DESC NULLS LAST, question_text
    LIMIT v_top_question_limit
  ),
  prior_topic_stats AS (
    SELECT
      t.id AS topic_id,
      t.name AS topic_name,
      COUNT(DISTINCT pa.question_id)::INT AS question_count,
      COUNT(*)::INT AS total_appearances
    FROM prior_appearances pa
    JOIN public.question q ON q.id = pa.question_id
    JOIN public.topic t ON t.id = q.topic_id
    GROUP BY t.id, t.name
  ),
  predicted_topics AS (
    SELECT *
    FROM prior_topic_stats
    ORDER BY total_appearances DESC, question_count DESC, topic_name
    LIMIT v_top_topic_limit
  ),
  latest_totals AS (
    SELECT
      (SELECT COUNT(*)::INT FROM latest_appearances) AS question_count,
      CASE
        WHEN ABS(raw.raw_total - 200) <= 15 THEN 200
        WHEN ABS(raw.raw_total - 100) <= 12 THEN 100
        ELSE raw.raw_total
      END AS total_marks
    FROM (
      SELECT COALESCE(SUM(COALESCE(la.marks, 0)), 0)::INT AS raw_total
      FROM latest_appearances la
    ) raw
  ),
  latest_scored AS (
    SELECT
      la.*,
      best.prior_question_id AS matched_prior_question_id,
      best.prior_appearance_count AS matched_prior_appearance_count,
      (best.prior_question_id IS NOT NULL) AS is_prepared
    FROM latest_appearances la
    LEFT JOIN LATERAL (
      SELECT
        rp.question_id AS prior_question_id,
        rp.prior_appearance_count
      FROM ranked_prior_questions rp
      WHERE public.questions_match_for_prediction(la.question_id, rp.question_id)
      ORDER BY rp.prior_appearance_count DESC, rp.repeat_rank ASC
      LIMIT 1
    ) best ON true
  ),
  latest_hits AS (
    SELECT ls.*
    FROM latest_scored ls
    WHERE ls.is_prepared
  ),
  hit_totals AS (
    SELECT
      COUNT(*)::INT AS question_hits,
      COALESCE(SUM(COALESCE(lh.marks, 0)), 0)::INT AS prepared_marks
    FROM latest_hits lh
  ),
  latest_topic_ids AS (
    SELECT DISTINCT la.topic_id FROM latest_appearances la
  ),
  topic_hits AS (
    SELECT COUNT(*)::INT AS topics_hit
    FROM predicted_topics pt
    WHERE pt.topic_id IN (SELECT topic_id FROM latest_topic_ids)
  ),
  study_depth_tier_defs AS (
    SELECT unnest(ARRAY[20, 30, 40])::INT AS study_question_count
  ),
  study_depth_tier_hits AS (
    SELECT DISTINCT
      td.study_question_count,
      la.question_id,
      la.marks
    FROM study_depth_tier_defs td
    JOIN latest_appearances la ON true
    WHERE EXISTS (
      SELECT 1
      FROM ranked_prior_questions rp
      WHERE rp.repeat_rank <= td.study_question_count
        AND (
          public.questions_match_for_prediction(la.question_id, rp.question_id)
          OR la.topic_id = rp.topic_id
        )
    )
  ),
  study_depth_tiers AS (
    SELECT
      td.study_question_count,
      COUNT(h.question_id)::INT AS covered_questions,
      COALESCE(SUM(h.marks), 0)::INT AS covered_marks
    FROM study_depth_tier_defs td
    LEFT JOIN study_depth_tier_hits h
      ON h.study_question_count = td.study_question_count
    GROUP BY td.study_question_count
  ),
  study_pool_tiers AS (
    SELECT
      td.study_question_count,
      COUNT(rp.question_id)::INT AS pool_questions,
      COALESCE(SUM(COALESCE(rp.marks, 0)), 0)::INT AS pool_marks,
      COALESCE(ROUND(AVG(rp.prior_appearance_count), 1), 0)::NUMERIC AS avg_repeat_count,
      COUNT(DISTINCT rp.topic_id)::INT AS pool_topics
    FROM study_depth_tier_defs td
    LEFT JOIN ranked_prior_questions rp
      ON rp.repeat_rank <= td.study_question_count
    GROUP BY td.study_question_count
  ),
  study_topic_tiers AS (
    SELECT
      td.study_question_count,
      COUNT(DISTINCT la.topic_id)::INT AS exam_topics_covered
    FROM study_depth_tier_defs td
    JOIN latest_appearances la ON true
    WHERE la.topic_id IN (
      SELECT rp.topic_id
      FROM ranked_prior_questions rp
      WHERE rp.repeat_rank <= td.study_question_count
    )
    GROUP BY td.study_question_count
  ),
  repeat_bank_stats AS (
    SELECT COUNT(*)::INT AS distinct_repeat_questions
    FROM prior_question_stats
  )
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM latest_paper) THEN
      jsonb_build_object(
        'eligible', false,
        'reason', 'no_latest_paper',
        'prior_paper_count', 0,
        'required_prior_papers', v_min_prior_papers
      )
    WHEN (SELECT prior_paper_count FROM prior_counts) < v_min_prior_papers THEN
      jsonb_build_object(
        'eligible', false,
        'reason', 'insufficient_papers',
        'prior_paper_count', (SELECT prior_paper_count FROM prior_counts),
        'required_prior_papers', v_min_prior_papers,
        'latest_paper', (
          SELECT jsonb_build_object(
            'id', lp.id,
            'year', lp.year,
            'session', lp.session,
            'exam_variant', lp.exam_variant,
            'sort_key', lp.sort_key
          )
          FROM latest_paper lp
        )
      )
    ELSE
      jsonb_build_object(
        'eligible', true,
        'required_prior_papers', v_min_prior_papers,
        'prior_paper_count', (SELECT prior_paper_count FROM prior_counts),
        'latest_paper', (
          SELECT jsonb_build_object(
            'id', lp.id,
            'year', lp.year,
            'session', lp.session,
            'exam_variant', lp.exam_variant,
            'sort_key', lp.sort_key
          )
          FROM latest_paper lp
        ),
        'latest_exam', jsonb_build_object(
          'question_count', COALESCE((SELECT question_count FROM latest_totals), 0),
          'total_marks', COALESCE((SELECT total_marks FROM latest_totals), 0)
        ),
        'exam_snapshot', jsonb_build_object(
          'distinct_repeat_questions', COALESCE((SELECT distinct_repeat_questions FROM repeat_bank_stats), 0),
          'ranked_questions_available', COALESCE((SELECT COUNT(*)::INT FROM ranked_prior_questions), 0)
        ),
        'study_depth_report', jsonb_build_object(
          'total_marks', COALESCE((SELECT total_marks FROM latest_totals), 0),
          'total_questions', COALESCE((SELECT question_count FROM latest_totals), 0),
          'tiers', COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'study_question_count', sdt.study_question_count,
                  'pool_questions', COALESCE(spt.pool_questions, 0),
                  'pool_marks', COALESCE(spt.pool_marks, 0),
                  'avg_repeat_count', COALESCE(spt.avg_repeat_count, 0),
                  'pool_topics', COALESCE(spt.pool_topics, 0),
                  'exam_topics_covered', COALESCE(stt.exam_topics_covered, 0),
                  'covered_marks', sdt.covered_marks,
                  'covered_questions', sdt.covered_questions,
                  'marks_rate', CASE
                    WHEN COALESCE((SELECT total_marks FROM latest_totals), 0) > 0
                      THEN round((
                        sdt.covered_marks::NUMERIC
                        / (SELECT total_marks FROM latest_totals)
                      ) * 100)::INT
                    ELSE 0
                  END,
                  'question_rate', CASE
                    WHEN COALESCE((SELECT question_count FROM latest_totals), 0) > 0
                      THEN round((
                        sdt.covered_questions::NUMERIC
                        / (SELECT question_count FROM latest_totals)
                      ) * 100)::INT
                    ELSE 0
                  END
                )
                ORDER BY sdt.study_question_count
              )
              FROM study_depth_tiers sdt
              LEFT JOIN study_pool_tiers spt
                ON spt.study_question_count = sdt.study_question_count
              LEFT JOIN study_topic_tiers stt
                ON stt.study_question_count = sdt.study_question_count
            ),
            '[]'::jsonb
          )
        ),
        'preparedness', jsonb_build_object(
          'prepared_marks', COALESCE((SELECT prepared_marks FROM hit_totals), 0),
          'total_marks', COALESCE((SELECT total_marks FROM latest_totals), 0),
          'marks_rate', CASE
            WHEN COALESCE((SELECT total_marks FROM latest_totals), 0) > 0
              THEN round((
                COALESCE((SELECT prepared_marks FROM hit_totals), 0)::NUMERIC
                / (SELECT total_marks FROM latest_totals)
              ) * 100)::INT
            ELSE 0
          END,
          'question_hits', COALESCE((SELECT question_hits FROM hit_totals), 0),
          'question_count', COALESCE((SELECT question_count FROM latest_totals), 0),
          'question_rate', CASE
            WHEN COALESCE((SELECT question_count FROM latest_totals), 0) > 0
              THEN round((
                COALESCE((SELECT question_hits FROM hit_totals), 0)::NUMERIC
                / (SELECT question_count FROM latest_totals)
              ) * 100)::INT
            ELSE 0
          END,
          'topics_hit', COALESCE((SELECT topics_hit FROM topic_hits), 0),
          'topics_total', v_top_topic_limit,
          'topics_rate', CASE
            WHEN v_top_topic_limit > 0
              THEN round((
                COALESCE((SELECT topics_hit FROM topic_hits), 0)::NUMERIC
                / v_top_topic_limit
              ) * 100)::INT
            ELSE 0
          END
        ),
        'predicted_questions', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', pq.question_id,
                'question_text', pq.question_text,
                'content', pq.content,
                'marks', pq.marks,
                'question_type', pq.question_type,
                'topic_name', pq.topic_name,
                'prior_appearance_count', pq.prior_appearance_count,
                'appeared_on_latest_exam', EXISTS (
                  SELECT 1
                  FROM latest_scored ls
                  WHERE ls.is_prepared
                    AND (
                      ls.matched_prior_question_id = pq.question_id
                      OR public.questions_match_for_prediction(ls.question_id, pq.question_id)
                    )
                )
              )
              ORDER BY pq.prior_appearance_count DESC, pq.marks DESC NULLS LAST, pq.question_text
            )
            FROM predicted_questions pq
          ),
          '[]'::jsonb
        ),
        'predicted_topics', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', pt.topic_id,
                'name', pt.topic_name,
                'question_count', pt.question_count,
                'total_appearances', pt.total_appearances,
                'appeared_on_latest_exam', pt.topic_id IN (SELECT topic_id FROM latest_topic_ids)
              )
              ORDER BY pt.total_appearances DESC, pt.question_count DESC, pt.topic_name
            )
            FROM predicted_topics pt
          ),
          '[]'::jsonb
        ),
        'prior_repeat_pool', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', pqs.question_id,
                'question_text', pqs.question_text,
                'content', pqs.content,
                'marks', pqs.marks,
                'question_type', pqs.question_type,
                'topic_name', pqs.topic_name,
                'prior_appearance_count', pqs.prior_appearance_count
              )
              ORDER BY pqs.prior_appearance_count DESC, pqs.marks DESC NULLS LAST, pqs.question_text
            )
            FROM prior_question_stats pqs
            WHERE pqs.prior_appearance_count >= 2
            LIMIT 40
          ),
          '[]'::jsonb
        ),
        'ranked_prior_questions', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', rp.question_id,
                'question_text', rp.question_text,
                'content', rp.content,
                'marks', rp.marks,
                'question_type', rp.question_type,
                'topic_name', rp.topic_name,
                'topic_id', rp.topic_id,
                'prior_appearance_count', rp.prior_appearance_count,
                'repeat_rank', rp.repeat_rank
              )
              ORDER BY rp.repeat_rank
            )
            FROM ranked_prior_questions rp
            WHERE rp.repeat_rank <= 50
          ),
          '[]'::jsonb
        ),
        'latest_exam_questions', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', la.question_id,
                'question_text', la.question_text,
                'content', la.content,
                'marks', la.marks,
                'question_type', la.question_type,
                'topic_name', la.topic_name,
                'topic_id', la.topic_id,
                'was_predicted', ls.is_prepared,
                'matched_prior_question_id', ls.matched_prior_question_id,
                'matched_prior_appearance_count', COALESCE(ls.matched_prior_appearance_count, 0)
              )
              ORDER BY la.marks DESC NULLS LAST, la.question_text
            )
            FROM latest_appearances la
            JOIN latest_scored ls ON ls.appearance_id = la.appearance_id
          ),
          '[]'::jsonb
        )
      )
  END
      FROM (SELECT 1) AS anchor
    ),
    jsonb_build_object(
      'eligible', false,
      'reason', 'no_data',
      'prior_paper_count', 0,
      'required_prior_papers', v_min_prior_papers
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.paper_session_sort_key(SMALLINT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.paper_session_sort_key(SMALLINT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.normalize_question_text(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_question_text(TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.questions_match_for_prediction(UUID, UUID, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.questions_match_for_prediction(UUID, UUID, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_prediction_retrospective_analysis(UUID, UUID[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_prediction_retrospective_analysis(UUID, UUID[]) TO service_role;

-- Admin: subjects eligible for bulk Prediction Analysis pre-generation.
-- Default threshold: 5 completed papers (same as 4 prior + 1 latest exam).
DROP FUNCTION IF EXISTS public.admin_list_prediction_report_candidates(INTEGER);

CREATE OR REPLACE FUNCTION public.admin_list_prediction_report_candidates(
  p_min_completed_papers INTEGER DEFAULT 5
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can list prediction report candidates.';
  END IF;

  IF p_min_completed_papers IS NULL OR p_min_completed_papers < 1 THEN
    RAISE EXCEPTION 'p_min_completed_papers must be at least 1.';
  END IF;

  RETURN COALESCE(
    (
      WITH subject_papers AS (
        SELECT
          sa.subject_id,
          qp.id AS paper_id,
          qp.year,
          qp.session,
          qp.exam_variant,
          public.paper_session_sort_key(qp.year, qp.session) AS sort_key
        FROM public.question_paper qp
        JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
        WHERE qp.processing_status = 'completed'
      ),
      paper_counts AS (
        SELECT subject_id, COUNT(*)::INT AS completed_paper_count
        FROM subject_papers
        GROUP BY subject_id
        HAVING COUNT(*) >= p_min_completed_papers
      ),
      latest_by_subject AS (
        SELECT DISTINCT ON (sp.subject_id)
          sp.subject_id,
          sp.paper_id AS latest_paper_id,
          sp.year,
          sp.session,
          sp.exam_variant
        FROM subject_papers sp
        JOIN paper_counts pc ON pc.subject_id = sp.subject_id
        ORDER BY
          sp.subject_id,
          sp.sort_key DESC,
          CASE WHEN sp.exam_variant = 'REGULAR' THEN 0 ELSE 1 END,
          sp.year DESC,
          sp.paper_id DESC
      )
      SELECT jsonb_agg(row_payload ORDER BY row_payload->>'subject_name')
      FROM (
        SELECT jsonb_build_object(
          'subject_id', sub.id,
          'subject_name', COALESCE(sub.full_name, sub.canonical_name),
          'canonical_name', sub.canonical_name,
          'university_id', uni.id,
          'university_name', uni.name,
          'program_id', prog.id,
          'program_name', prog.name,
          'branch_id', br.id,
          'branch_name', br.name,
          'completed_paper_count', pc.completed_paper_count,
          'latest_paper_id', lbs.latest_paper_id,
          'latest_paper_label', trim(
            both ' '
            FROM concat_ws(
              ' ',
              upper(lbs.session),
              lbs.year::TEXT,
              CASE WHEN lbs.exam_variant IS NOT NULL AND lbs.exam_variant <> 'REGULAR' THEN lbs.exam_variant END
            )
          ),
          'report_status', pr.status,
          'report_generated_at', pr.generated_at,
          'prior_paper_count', CASE
            WHEN pr.stats_analysis ? 'prior_paper_count'
              THEN (pr.stats_analysis->>'prior_paper_count')::INT
            ELSE NULL
          END,
          -- Compact cache slice so the admin list can compute the same
          -- top-40 shortlist marks % as PredictionConfidenceNote
          -- (buildTop40ShortlistSummary) on the client.
          'proof', CASE
            WHEN pr.status = 'ready' AND pr.stats_analysis IS NOT NULL THEN jsonb_build_object(
              'ranked_prior_questions', COALESCE(pr.stats_analysis->'ranked_prior_questions', '[]'::jsonb),
              'predicted_questions', COALESCE(pr.stats_analysis->'predicted_questions', '[]'::jsonb),
              'prior_repeat_pool', COALESCE(pr.stats_analysis->'prior_repeat_pool', '[]'::jsonb),
              'latest_exam_questions', COALESCE(pr.stats_analysis->'latest_exam_questions', '[]'::jsonb),
              'latest_exam', pr.stats_analysis->'latest_exam',
              'latest_paper', pr.stats_analysis->'latest_paper',
              'study_depth_report', jsonb_build_object(
                'total_marks', COALESCE(
                  (pr.stats_analysis #>> '{study_depth_report,total_marks}')::INT,
                  (pr.stats_analysis #>> '{latest_exam,total_marks}')::INT,
                  0
                )
              ),
              'ai_latest_questions', COALESCE(pr.ai_report->'latestQuestions', '[]'::jsonb)
            )
            ELSE NULL
          END,
          'predicted_question_count', CASE
            WHEN jsonb_typeof(pr.stats_analysis->'predicted_questions') = 'array'
              THEN jsonb_array_length(pr.stats_analysis->'predicted_questions')
            ELSE NULL
          END
        ) AS row_payload
        FROM paper_counts pc
        JOIN public.subject sub ON sub.id = pc.subject_id
        JOIN public.university uni ON uni.id = sub.university_id
        JOIN public.program prog ON prog.id = sub.program_id
        JOIN public.branch br ON br.id = sub.branch_id
        JOIN latest_by_subject lbs ON lbs.subject_id = pc.subject_id
        LEFT JOIN public.prediction_retrospective_report pr
          ON pr.subject_id = pc.subject_id
         AND pr.scheme_key = ''
         AND pr.latest_paper_id = lbs.latest_paper_id
        WHERE sub.is_active = true
      ) ranked
    ),
    '[]'::jsonb
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_prediction_report_candidates(INTEGER) TO authenticated;

-- Admin: remove cached prediction analysis reports (AI + stats cache rows).
DROP FUNCTION IF EXISTS public.admin_clear_prediction_report(UUID, UUID);
DROP FUNCTION IF EXISTS public.admin_clear_all_prediction_reports();

CREATE OR REPLACE FUNCTION public.admin_clear_prediction_report(
  p_subject_id UUID,
  p_latest_paper_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can clear prediction reports.';
  END IF;

  IF p_subject_id IS NULL OR p_latest_paper_id IS NULL THEN
    RAISE EXCEPTION 'subject_id and latest_paper_id are required.';
  END IF;

  DELETE FROM public.prediction_retrospective_report
  WHERE subject_id = p_subject_id
    AND latest_paper_id = p_latest_paper_id
    AND scheme_key = '';

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', TRUE,
    'deleted_count', v_deleted
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_clear_all_prediction_reports()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can clear prediction reports.';
  END IF;

  DELETE FROM public.prediction_retrospective_report
  WHERE true;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', TRUE,
    'deleted_count', v_deleted
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_clear_prediction_report(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_prediction_report(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.admin_clear_all_prediction_reports() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_clear_all_prediction_reports() TO service_role;

-- Admin: subjects eligible for bulk AI model paper pre-generation.
DROP FUNCTION IF EXISTS public.admin_list_model_paper_candidates(INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.admin_list_model_paper_candidates(
  p_min_completed_papers INTEGER DEFAULT 5,
  p_min_questions INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can list model paper candidates.';
  END IF;

  IF p_min_completed_papers IS NULL OR p_min_completed_papers < 1 THEN
    RAISE EXCEPTION 'p_min_completed_papers must be at least 1.';
  END IF;

  IF p_min_questions IS NULL OR p_min_questions < 1 THEN
    RAISE EXCEPTION 'p_min_questions must be at least 1.';
  END IF;

  RETURN COALESCE(
    (
      WITH subject_papers AS (
        SELECT sa.subject_id, COUNT(*)::INT AS completed_paper_count
        FROM public.question_paper qp
        JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
        WHERE qp.processing_status = 'completed'
        GROUP BY sa.subject_id
        HAVING COUNT(*) >= p_min_completed_papers
      ),
      question_counts AS (
        SELECT t.subject_id, COUNT(q.id)::INT AS question_count
        FROM public.topic t
        JOIN public.question q ON q.topic_id = t.id AND q.is_active = true
        GROUP BY t.subject_id
        HAVING COUNT(q.id) >= p_min_questions
      ),
      model_slots AS (
        SELECT
          mq.subject_id,
          COUNT(*) FILTER (WHERE mq.status = 'ready')::INT AS ready_count,
          COUNT(*) FILTER (WHERE mq.status = 'failed')::INT AS failed_count,
          COUNT(*) FILTER (WHERE mq.status = 'generating')::INT AS generating_count,
          MAX(mq.generated_at) AS last_generated_at
        FROM public.model_question_paper mq
        GROUP BY mq.subject_id
      )
      SELECT jsonb_agg(row_payload ORDER BY row_payload->>'subject_name')
      FROM (
        SELECT jsonb_build_object(
          'subject_id', sub.id,
          'subject_name', COALESCE(sub.full_name, sub.canonical_name),
          'canonical_name', sub.canonical_name,
          'branch_name', br.name,
          'completed_paper_count', sp.completed_paper_count,
          'question_count', qc.question_count,
          'papers_ready_count', COALESCE(ms.ready_count, 0),
          'report_status', CASE
            WHEN COALESCE(ms.ready_count, 0) >= 1 THEN 'ready'
            WHEN COALESCE(ms.failed_count, 0) > 0 THEN 'failed'
            WHEN COALESCE(ms.generating_count, 0) > 0 THEN 'generating'
            WHEN COALESCE(ms.ready_count, 0) > 0 THEN 'partial'
            ELSE 'none'
          END,
          'report_generated_at', ms.last_generated_at
        ) AS row_payload
        FROM subject_papers sp
        JOIN question_counts qc ON qc.subject_id = sp.subject_id
        JOIN public.subject sub ON sub.id = sp.subject_id
        JOIN public.branch br ON br.id = sub.branch_id
        LEFT JOIN model_slots ms ON ms.subject_id = sp.subject_id
        WHERE sub.is_active = true
      ) ranked
    ),
    '[]'::jsonb
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_model_paper_candidates(INTEGER, INTEGER) TO authenticated;


-- ============================================================
-- (e.1) Admin: manually fix a paper's curriculum scheme
-- ============================================================
-- Covers every case handle-paper-upload flags instead of guessing
-- silently (all non-blocking — the paper is always fully processed,
-- just under a best-guess scheme/alias until an admin confirms):
--   - scheme_unresolved: the printed subject code (e.g. "17MAT11" vs
--     "14MAT11") didn't match any known scheme-prefix rule at all.
--   - scheme_alias_unconfirmed: the prefix matched a scheme
--     confidently, but this is the first paper ever seen for that
--     (subject, scheme) pair — the auto-created link isn't confirmed.
--   - scheme_conflict: the prefix matched a scheme that already has
--     an alias for this subject, but this paper's printed subject
--     name doesn't match the name already on file for that scheme.
--
-- Re-points the paper at the correct (subject, scheme) subject_alias
-- — creating it if this subject has never had a paper under that
-- scheme before — then bulk-refreshes scheme_year/scheme_id on every
-- question_appearance row already inserted for this paper (they were
-- stamped with the fallback/best-guess scheme at extraction time),
-- and marks the matching open issue(s) resolved.
CREATE OR REPLACE FUNCTION public.admin_fix_question_paper_scheme(
  p_question_paper_id UUID,
  p_scheme_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_id UUID;
  v_semester SMALLINT;
  v_subject_full_name VARCHAR(150);
  v_university_id UUID;
  v_program_id UUID;
  v_scheme_university_id UUID;
  v_scheme_program_id UUID;
  v_scheme_year SMALLINT;
  v_alias_id UUID;
  v_updated_appearances INTEGER;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can fix a paper''s scheme.';
  END IF;

  SELECT sa.subject_id, sa.semester, sub.full_name, sub.university_id, sub.program_id
    INTO v_subject_id, v_semester, v_subject_full_name, v_university_id, v_program_id
  FROM public.question_paper qp
  JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
  JOIN public.subject sub ON sub.id = sa.subject_id
  WHERE qp.id = p_question_paper_id;

  IF v_subject_id IS NULL THEN
    RAISE EXCEPTION 'Question paper % not found.', p_question_paper_id;
  END IF;

  SELECT university_id, program_id, year_start
    INTO v_scheme_university_id, v_scheme_program_id, v_scheme_year
  FROM public.scheme
  WHERE id = p_scheme_id;

  IF v_scheme_year IS NULL THEN
    RAISE EXCEPTION 'Scheme % not found.', p_scheme_id;
  END IF;

  IF v_scheme_university_id IS DISTINCT FROM v_university_id
     OR v_scheme_program_id IS DISTINCT FROM v_program_id THEN
    RAISE EXCEPTION 'Selected scheme does not belong to this paper''s university/program.';
  END IF;

  -- Find-or-create the (subject, scheme) alias — identity is
  -- (scheme_id, subject_id) only, per subject_alias's UNIQUE constraint.
  SELECT id INTO v_alias_id
  FROM public.subject_alias
  WHERE subject_id = v_subject_id AND scheme_id = p_scheme_id;

  IF v_alias_id IS NULL THEN
    INSERT INTO public.subject_alias (subject_id, scheme_id, full_name, semester)
    VALUES (v_subject_id, p_scheme_id, v_subject_full_name, v_semester)
    RETURNING id INTO v_alias_id;
  END IF;

  UPDATE public.question_paper
  SET subject_alias_id = v_alias_id,
      updated_at = NOW()
  WHERE id = p_question_paper_id;

  UPDATE public.question_appearance
  SET scheme_year = v_scheme_year,
      scheme_id = p_scheme_id
  WHERE question_paper_id = p_question_paper_id;
  GET DIAGNOSTICS v_updated_appearances = ROW_COUNT;

  UPDATE public.paper_processing_issue
  SET resolved_at = NOW()
  WHERE question_paper_id = p_question_paper_id
    AND issue_code IN ('scheme_unresolved', 'scheme_alias_unconfirmed', 'scheme_conflict')
    AND resolved_at IS NULL;

  RETURN jsonb_build_object(
    'success', TRUE,
    'question_paper_id', p_question_paper_id,
    'subject_alias_id', v_alias_id,
    'scheme_id', p_scheme_id,
    'scheme_year', v_scheme_year,
    'updated_appearances', v_updated_appearances
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_fix_question_paper_scheme(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_fix_question_paper_scheme(UUID, UUID) TO service_role;

-- Manual backfill for programs created before the auto-seed trigger
-- existed (see 01_schema.sql). No is_admin_user() check inside the
-- function itself, so keep this service_role-only / run from the SQL
-- editor rather than granting to authenticated.
GRANT EXECUTE ON FUNCTION public.seed_default_vtu_schemes_for_program(UUID, UUID) TO service_role;

-- Generic "mark as reviewed" for any 'flagged' paper_processing_issue
-- that has no dedicated fix flow of its own (e.g. page_extraction_blocked
-- — there's nothing to "fix" from the DB's side, an admin just needs to
-- acknowledge it and, if warranted, re-upload/transcribe the missing
-- page separately). Scheme-related flags (scheme_unresolved,
-- scheme_alias_unconfirmed, scheme_conflict) are resolved via
-- admin_fix_question_paper_scheme() instead, which also stamps
-- resolved_at — this function works for those too, but the admin UI
-- only surfaces it for issue codes without a dedicated action.
CREATE OR REPLACE FUNCTION public.admin_resolve_paper_issue(
  p_issue_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated INTEGER;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can mark a paper issue as reviewed.';
  END IF;

  UPDATE public.paper_processing_issue
  SET resolved_at = NOW()
  WHERE id = p_issue_id
    AND resolved_at IS NULL;
  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Paper issue % not found or already resolved.', p_issue_id;
  END IF;

  RETURN jsonb_build_object('success', TRUE, 'issue_id', p_issue_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_resolve_paper_issue(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_paper_issue(UUID) TO service_role;

-- ============================================================
-- Undo-a-mistake-upload cleanup: admin_delete_question_paper()
-- and admin_delete_subject().
--
-- Shared cascade logic lives in the private
-- _admin_delete_question_paper_cascade() helper (not granted to
-- anyone directly — only reachable through the two admin_* wrappers
-- below, which each do their own is_admin_user() check first).
--
-- Per-paper deletion is intentionally "surgical": it only removes
-- THIS paper's question_appearance rows, then recomputes
-- occurrence_count for every question that had one. A question that's
-- also appeared in other papers stays fully intact; a question that's
-- now orphaned (occurrence_count = 0) is soft-deactivated
-- (is_active = false) rather than hard-deleted, so it doesn't break
-- user_bookmark / user_progress / content_report / question_solution
-- rows still pointing at it — those are real user data, not mistakes.
-- Storage bytes are NOT deleted here (SQL can't call the Storage
-- API) — the caller (admin.js) removes the returned storage_path
-- from the bucket after this succeeds.
CREATE OR REPLACE FUNCTION public._admin_delete_question_paper_cascade(
  p_question_paper_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_storage_path TEXT;
  v_deleted_appearances INTEGER := 0;
  v_affected_question_ids UUID[];
BEGIN
  SELECT storage_path INTO v_storage_path
  FROM public.question_paper
  WHERE id = p_question_paper_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Question paper % not found.', p_question_paper_id;
  END IF;

  SELECT ARRAY_AGG(DISTINCT question_id) INTO v_affected_question_ids
  FROM public.question_appearance
  WHERE question_paper_id = p_question_paper_id;

  DELETE FROM public.question_appearance WHERE question_paper_id = p_question_paper_id;
  GET DIAGNOSTICS v_deleted_appearances = ROW_COUNT;

  DELETE FROM public.ai_extraction_result WHERE question_paper_id = p_question_paper_id;
  DELETE FROM public.ai_processing_log WHERE question_paper_id = p_question_paper_id;
  -- Any issue rows for this paper are moot once the paper itself is
  -- gone — leaving them around kept them showing up in the admin table
  -- as rows for a paper that no longer exists. Matched by BOTH keys:
  -- question_paper_id catches extraction-stage issues linked to the
  -- row, while storage_path catches upload-stage issues that were
  -- logged with question_paper_id = NULL (e.g. a duplicate_paper
  -- "skipped" record from a colliding upload attempt) — the admin
  -- table groups events per storage_path, so those would otherwise
  -- survive deletion as their own orphaned row.
  DELETE FROM public.paper_processing_issue
  WHERE question_paper_id = p_question_paper_id
     OR (v_storage_path IS NOT NULL AND storage_path = v_storage_path);

  IF v_affected_question_ids IS NOT NULL THEN
    UPDATE public.question q
    SET occurrence_count = sub.remaining,
        is_active = (sub.remaining > 0)
    FROM (
      SELECT qid AS question_id,
             (SELECT COUNT(*) FROM public.question_appearance qa WHERE qa.question_id = qid) AS remaining
      FROM UNNEST(v_affected_question_ids) AS qid
    ) sub
    WHERE q.id = sub.question_id;
  END IF;

  DELETE FROM public.question_paper WHERE id = p_question_paper_id;

  RETURN jsonb_build_object(
    'question_paper_id', p_question_paper_id,
    'storage_path', v_storage_path,
    'deleted_appearances', v_deleted_appearances,
    'affected_question_count', COALESCE(array_length(v_affected_question_ids, 1), 0)
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public._admin_delete_question_paper_cascade(UUID) FROM PUBLIC;

-- Deletes one accidentally-uploaded paper and every occurrence it
-- created (its question_appearance rows), without touching the
-- subject/topic/question bank otherwise. Returns storage_path so the
-- caller can also remove the PDF from the "question-papers" bucket.
CREATE OR REPLACE FUNCTION public.admin_delete_question_paper(
  p_question_paper_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can delete a question paper.';
  END IF;

  RETURN public._admin_delete_question_paper_cascade(p_question_paper_id) || jsonb_build_object('success', TRUE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_question_paper(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_question_paper(UUID) TO service_role;

-- Deletes an entire mistakenly-created subject: every paper under it
-- (via the same cascade as admin_delete_question_paper), its topics
-- and question bank, and the subject row itself. Unlike per-paper
-- deletion, this is a total wipe — there's no subject/topic left for
-- an orphaned question to stay soft-deactivated under, so question
-- rows (and their solutions/bookmarks/progress) are hard-deleted here.
--
-- Refuses to run if the subject has any real payment/subscription
-- history — that's money that's already changed hands, and an
-- "undo my mistake" button should never be the thing that erases it.
-- Those need a manual/refund-aware cleanup instead.
CREATE OR REPLACE FUNCTION public.admin_delete_subject(
  p_subject_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_paper_id UUID;
  v_deleted_paper_count INTEGER := 0;
  v_deleted_appearance_count INTEGER := 0;
  v_storage_paths TEXT[] := '{}';
  v_paper_result JSONB;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can delete a subject.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.subject WHERE id = p_subject_id) THEN
    RAISE EXCEPTION 'Subject % not found.', p_subject_id;
  END IF;

  IF EXISTS (SELECT 1 FROM public.payment_order_item WHERE subject_id = p_subject_id)
     OR EXISTS (SELECT 1 FROM public.payment_order WHERE subject_id = p_subject_id)
     OR EXISTS (SELECT 1 FROM public.subscription WHERE subject_id = p_subject_id) THEN
    RAISE EXCEPTION 'This subject has payment or subscription history and cannot be deleted this way. Handle it manually instead.';
  END IF;

  FOR v_paper_id IN
    SELECT qp.id
    FROM public.question_paper qp
    JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
    WHERE sa.subject_id = p_subject_id
  LOOP
    v_paper_result := public._admin_delete_question_paper_cascade(v_paper_id);
    v_deleted_paper_count := v_deleted_paper_count + 1;
    v_deleted_appearance_count := v_deleted_appearance_count + COALESCE((v_paper_result->>'deleted_appearances')::INTEGER, 0);
    IF v_paper_result->>'storage_path' IS NOT NULL THEN
      v_storage_paths := v_storage_paths || (v_paper_result->>'storage_path');
    END IF;
  END LOOP;

  -- Every appearance under this subject is gone now (loop above), so
  -- every remaining question row under it is orphaned — hard-delete
  -- the whole bank instead of leaving soft-deactivated rows with
  -- nowhere (no topic/subject) left to belong to.
  DELETE FROM public.question_solution WHERE question_id IN (
    SELECT q.id FROM public.question q JOIN public.topic t ON t.id = q.topic_id WHERE t.subject_id = p_subject_id
  );
  DELETE FROM public.user_bookmark WHERE question_id IN (
    SELECT q.id FROM public.question q JOIN public.topic t ON t.id = q.topic_id WHERE t.subject_id = p_subject_id
  );
  DELETE FROM public.user_progress WHERE question_id IN (
    SELECT q.id FROM public.question q JOIN public.topic t ON t.id = q.topic_id WHERE t.subject_id = p_subject_id
  );
  UPDATE public.content_report SET question_id = NULL WHERE question_id IN (
    SELECT q.id FROM public.question q JOIN public.topic t ON t.id = q.topic_id WHERE t.subject_id = p_subject_id
  );
  DELETE FROM public.question WHERE topic_id IN (SELECT id FROM public.topic WHERE subject_id = p_subject_id);
  DELETE FROM public.topic WHERE subject_id = p_subject_id;

  DELETE FROM public.syllabus_search_report WHERE subject_id = p_subject_id;
  DELETE FROM public.model_question_paper WHERE subject_id = p_subject_id;
  DELETE FROM public.prediction_retrospective_report WHERE subject_id = p_subject_id;
  DELETE FROM public.subject_pricing WHERE subject_id = p_subject_id;
  DELETE FROM public.subject_alias WHERE subject_id = p_subject_id;
  DELETE FROM public.subject WHERE id = p_subject_id;

  RETURN jsonb_build_object(
    'success', TRUE,
    'subject_id', p_subject_id,
    'deleted_paper_count', v_deleted_paper_count,
    'deleted_appearance_count', v_deleted_appearance_count,
    'storage_paths', to_jsonb(v_storage_paths)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_delete_subject(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_subject(UUID) TO service_role;

-- ============================================================
-- Session/device limit: get_max_registered_devices(),
-- register_device(), check_device_session(), admin_reset_user_devices()
-- — see user_device/security_event comments in 01_schema.sql for the
-- overall design. Called from src/hooks/useDeviceSessionGuard.js.
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_max_registered_devices()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT max_registered_devices FROM public.security_settings WHERE id = 1),
    5
  );
$$;

GRANT EXECUTE ON FUNCTION public.get_max_registered_devices() TO authenticated;

-- Called once per app load/sign-in (not on every token refresh) with a
-- fingerprint computed client-side from browser/OS signals (never a
-- cookie/localStorage id — see deviceFingerprint.js for why). Decides
-- whether this device is allowed to hold the account's one active
-- session, and if signing in here bumps a different device off, logs
-- that for admin review. Admin accounts are exempt entirely (see below).
CREATE OR REPLACE FUNCTION public.register_device(
  p_fingerprint TEXT,
  p_label TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_id UUID;
  v_device_count INT;
  v_max_devices INT;
  v_previous_active RECORD;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;
  IF p_fingerprint IS NULL OR length(trim(p_fingerprint)) = 0 THEN
    RAISE EXCEPTION 'Device fingerprint is required.';
  END IF;

  -- Admins are exempt from the device cap / single-active-session rule
  -- entirely — they can be signed in from as many devices as they like,
  -- with none of them bumping another. Not tracked in user_device at
  -- all, so this returns before touching that table.
  IF public.is_admin_user() THEN
    RETURN jsonb_build_object('allowed', TRUE);
  END IF;

  v_max_devices := public.get_max_registered_devices();

  -- Serializes concurrent registrations for the same user so two brand
  -- new devices signing in at the same instant can't both squeeze past
  -- the device cap (check-then-insert below would otherwise race).
  PERFORM pg_advisory_xact_lock(hashtext(v_user_id::text));

  SELECT id INTO v_existing_id FROM public.user_device
    WHERE user_id = v_user_id AND device_fingerprint = p_fingerprint;

  -- Only enforce the cap for a genuinely new device — a known device
  -- re-registering (e.g. reopening the app) never counts against itself.
  IF v_existing_id IS NULL THEN
    SELECT COUNT(*) INTO v_device_count FROM public.user_device WHERE user_id = v_user_id;
    IF v_device_count >= v_max_devices THEN
      INSERT INTO public.security_event (user_id, event_type, device_label, detail)
      VALUES (
        v_user_id, 'blocked_third_device', p_label,
        format(
          'Login blocked — this account already has %s registered devices (limit %s).',
          v_device_count,
          v_max_devices
        )
      );
      RETURN jsonb_build_object(
        'allowed', FALSE,
        'reason', 'device_limit_reached',
        'max_devices', v_max_devices,
        'device_count', v_device_count
      );
    END IF;
  END IF;

  -- Only one device may hold the active session at a time — demote
  -- whichever OTHER device currently has it, whether this is a known
  -- device re-signing-in or a brand new 2nd device. Do this BEFORE the
  -- insert/update below so the partial unique index on is_active is
  -- never violated even momentarily within the transaction.
  SELECT * INTO v_previous_active FROM public.user_device
    WHERE user_id = v_user_id AND is_active AND id IS DISTINCT FROM v_existing_id;

  IF v_previous_active.id IS NOT NULL THEN
    UPDATE public.user_device SET is_active = FALSE WHERE id = v_previous_active.id;
    INSERT INTO public.security_event (user_id, event_type, device_label, other_device_label, detail)
    VALUES (
      v_user_id, 'device_signed_out', v_previous_active.device_label, p_label,
      'Signed out because the account was signed in from another device ("' || COALESCE(p_label, 'unknown') || '").'
    );
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.user_device
      SET is_active = TRUE, last_active_at = NOW(), device_label = COALESCE(p_label, device_label)
      WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.user_device (user_id, device_fingerprint, device_label, is_active, last_active_at)
    VALUES (v_user_id, p_fingerprint, p_label, TRUE, NOW());
  END IF;

  RETURN jsonb_build_object('allowed', TRUE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_device(TEXT, TEXT) TO authenticated;

-- Polled periodically (every ~45s + on tab focus, see
-- useDeviceSessionGuard.js) by every signed-in tab to notice — without
-- needing a live/realtime connection — that its device got bumped by a
-- newer sign-in elsewhere, so it can sign itself out client-side. A
-- fingerprint with no matching row at all (e.g. an admin reset this
-- account's devices) is treated the same as "not active" — sign out.
CREATE OR REPLACE FUNCTION public.check_device_session(
  p_fingerprint TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_is_active BOOLEAN;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('valid', FALSE);
  END IF;

  -- Admins were never registered into user_device in the first place
  -- (see register_device) — always valid, nothing to look up.
  IF public.is_admin_user() THEN
    RETURN jsonb_build_object('valid', TRUE);
  END IF;

  SELECT is_active INTO v_is_active FROM public.user_device
    WHERE user_id = v_user_id AND device_fingerprint = p_fingerprint;

  IF v_is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('valid', FALSE);
  END IF;

  UPDATE public.user_device SET last_active_at = NOW()
    WHERE user_id = v_user_id AND device_fingerprint = p_fingerprint;

  RETURN jsonb_build_object('valid', TRUE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_device_session(TEXT) TO authenticated;

-- Support path for a user stuck at the registered-device cap (e.g.
-- lost/sold an old device) — admin clears all registered device rows,
-- freeing every slot. The user's next sign-in registers fresh, from scratch.
CREATE OR REPLACE FUNCTION public.admin_reset_user_devices(
  p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted INT;
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can reset a user''s registered devices.';
  END IF;

  DELETE FROM public.user_device WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('success', TRUE, 'devices_removed', v_deleted);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_user_devices(UUID) TO authenticated;

-- ============================================================
-- Admin insights — revenue, unlocks, content & prediction health
-- ============================================================
DROP FUNCTION IF EXISTS public.admin_get_insights_overview(UUID[], UUID[], UUID[], UUID[], INT[], TIMESTAMPTZ, TIMESTAMPTZ, INT);

CREATE OR REPLACE FUNCTION public.admin_get_insights_overview(
  p_university_ids UUID[] DEFAULT NULL,
  p_program_ids UUID[] DEFAULT NULL,
  p_branch_ids UUID[] DEFAULT NULL,
  p_subject_ids UUID[] DEFAULT NULL,
  p_semesters INT[] DEFAULT NULL,
  p_date_from TIMESTAMPTZ DEFAULT NULL,
  p_date_to TIMESTAMPTZ DEFAULT NULL,
  p_hot_limit INT DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hot_limit INT := GREATEST(COALESCE(p_hot_limit, 10), 1);
BEGIN
  IF NOT public.is_admin_user() THEN
    RAISE EXCEPTION 'Only admins can view insights.';
  END IF;

  RETURN (
    WITH
    matched_subjects AS (
      SELECT sub.id, sub.university_id, sub.program_id, sub.branch_id
      FROM public.subject sub
      WHERE sub.is_active = true
        AND (p_university_ids IS NULL OR sub.university_id = ANY(p_university_ids))
        AND (p_program_ids IS NULL OR sub.program_id = ANY(p_program_ids))
        AND (p_branch_ids IS NULL OR sub.branch_id = ANY(p_branch_ids))
        AND (p_subject_ids IS NULL OR sub.id = ANY(p_subject_ids))
        AND (
          p_semesters IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.subject_alias sa
            WHERE sa.subject_id = sub.id
              AND sa.semester = ANY(p_semesters)
          )
        )
    ),
    matched_users AS (
      SELECT u.id, u.current_sem, u.is_verified, u.created_at
      FROM public.app_user u
      WHERE COALESCE(u.is_admin, false) = false
        AND (p_university_ids IS NULL OR u.university_id = ANY(p_university_ids))
        AND (p_program_ids IS NULL OR u.program_id = ANY(p_program_ids))
        AND (p_branch_ids IS NULL OR u.branch_id = ANY(p_branch_ids))
        AND (p_semesters IS NULL OR u.current_sem = ANY(p_semesters))
    ),
    unlock_orders_in_range AS (
      SELECT
        po.id,
        po.user_id,
        po.amount_paid,
        po.discount_percent,
        po.status,
        po.created_at,
        date_trunc('day', po.created_at::TIMESTAMPTZ)::DATE AS day_start
      FROM public.payment_order po
      WHERE (p_date_from IS NULL OR po.created_at >= p_date_from)
        AND (p_date_to IS NULL OR po.created_at <= p_date_to)
        AND EXISTS (
          SELECT 1
          FROM public.payment_order_item poi
          JOIN matched_subjects ms ON ms.id = poi.subject_id
          WHERE poi.payment_order_id = po.id
        )
    ),
    completed_unlock_orders AS (
      SELECT *
      FROM unlock_orders_in_range
      WHERE status = 'completed'
    ),
    unlock_items AS (
      SELECT
        poi.id AS item_id,
        poi.subject_id,
        poi.base_amount,
        cuo.id AS order_id,
        cuo.amount_paid,
        cuo.discount_percent,
        cuo.day_start,
        ROUND(
          (
            poi.base_amount
            * (100 - COALESCE(cuo.discount_percent, 0))
            / 100.0
          )::NUMERIC,
          2
        ) AS item_revenue
      FROM public.payment_order_item poi
      JOIN completed_unlock_orders cuo ON cuo.id = poi.payment_order_id
      JOIN matched_subjects ms ON ms.id = poi.subject_id
    ),
    completed_credit_orders AS (
      SELECT
        sco.id,
        sco.user_id,
        sco.amount_paid,
        sco.credits,
        sco.created_at,
        date_trunc('day', sco.created_at)::DATE AS day_start
      FROM public.search_credit_order sco
      WHERE sco.status = 'completed'
        AND (p_date_from IS NULL OR sco.created_at >= p_date_from)
        AND (p_date_to IS NULL OR sco.created_at <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR sco.user_id IN (SELECT id FROM matched_users)
        )
        AND p_subject_ids IS NULL
    ),
    signup_rows AS (
      SELECT
        u.id,
        u.created_at,
        date_trunc('day', u.created_at::TIMESTAMPTZ)::DATE AS day_start
      FROM matched_users u
      WHERE (p_date_from IS NULL OR u.created_at >= p_date_from)
        AND (p_date_to IS NULL OR u.created_at <= p_date_to)
        AND p_subject_ids IS NULL
    ),
    subject_paper_counts AS (
      SELECT
        ms.id AS subject_id,
        COUNT(qp.id)::INT AS completed_paper_count
      FROM matched_subjects ms
      LEFT JOIN public.subject_alias sa ON sa.subject_id = ms.id
      LEFT JOIN public.question_paper qp
        ON qp.subject_alias_id = sa.id
       AND qp.processing_status = 'completed'
      GROUP BY ms.id
    ),
    prediction_subjects AS (
      SELECT
        spc.subject_id,
        spc.completed_paper_count,
        (
          SELECT qp.id
          FROM public.question_paper qp
          JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
          WHERE sa.subject_id = spc.subject_id
            AND qp.processing_status = 'completed'
          ORDER BY
            public.paper_session_sort_key(qp.year, qp.session) DESC,
            CASE WHEN qp.exam_variant = 'REGULAR' THEN 0 ELSE 1 END,
            qp.year DESC,
            qp.id DESC
          LIMIT 1
        ) AS latest_paper_id
      FROM subject_paper_counts spc
      WHERE spc.completed_paper_count >= 5
    ),
    prediction_status_rows AS (
      SELECT
        ps.subject_id,
        COALESCE(pr.status, 'none') AS report_status
      FROM prediction_subjects ps
      LEFT JOIN public.prediction_retrospective_report pr
        ON pr.subject_id = ps.subject_id
       AND pr.scheme_key = ''
       AND pr.latest_paper_id = ps.latest_paper_id
    ),
    -- AI extraction spend: catalog filters only (uni/program/branch/subject/sem).
    -- Commerce date range is ignored — paper extraction usually happens outside
    -- the same windows as unlocks/signups, so a 90-day revenue filter often
    -- made this series look empty even when historical costs exist.
    ai_cost_rows AS (
      SELECT
        aer.id,
        COALESCE(aer.estimated_cost, 0)::NUMERIC AS estimated_cost,
        COALESCE(aer.input_tokens, 0) AS input_tokens,
        COALESCE(aer.output_tokens, 0) AS output_tokens,
        COALESCE(NULLIF(TRIM(aer.model_name), ''), 'Unknown') AS model_name,
        COALESCE(NULLIF(TRIM(aer.provider), ''), 'Unknown') AS provider,
        aer.created_at,
        date_trunc('day', COALESCE(aer.created_at, NOW())::TIMESTAMPTZ)::DATE AS day_start
      FROM public.ai_extraction_result aer
      LEFT JOIN public.question_paper qp ON qp.id = aer.question_paper_id
      LEFT JOIN public.subject_alias sa ON sa.id = qp.subject_alias_id
      LEFT JOIN public.subject sub ON sub.id = sa.subject_id
      WHERE (
          p_university_ids IS NULL
          AND p_program_ids IS NULL
          AND p_branch_ids IS NULL
          AND p_subject_ids IS NULL
          AND p_semesters IS NULL
        )
        OR (
          sub.id IS NOT NULL
          AND (p_university_ids IS NULL OR sub.university_id = ANY(p_university_ids))
          AND (p_program_ids IS NULL OR sub.program_id = ANY(p_program_ids))
          AND (p_branch_ids IS NULL OR sub.branch_id = ANY(p_branch_ids))
          AND (p_subject_ids IS NULL OR sub.id = ANY(p_subject_ids))
          AND (p_semesters IS NULL OR sa.semester = ANY(p_semesters))
        )
    ),
    feedback_rows AS (
      SELECT
        f.id,
        f.category,
        f.created_at,
        date_trunc('day', f.created_at)::DATE AS day_start
      FROM public.user_feedback f
      WHERE (p_date_from IS NULL OR f.created_at >= p_date_from)
        AND (p_date_to IS NULL OR f.created_at <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR f.user_id IN (SELECT id FROM matched_users)
        )
        AND p_subject_ids IS NULL
    ),
    payment_query_rows AS (
      SELECT
        pq.id,
        pq.category,
        pq.status,
        pq.created_at,
        date_trunc('day', pq.created_at)::DATE AS day_start
      FROM public.user_payment_query pq
      WHERE (p_date_from IS NULL OR pq.created_at >= p_date_from)
        AND (p_date_to IS NULL OR pq.created_at <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR pq.user_id IN (SELECT id FROM matched_users)
        )
        AND p_subject_ids IS NULL
    ),
    bookmark_rows AS (
      SELECT
        ub.id,
        ub.created_at,
        date_trunc('day', ub.created_at::TIMESTAMPTZ)::DATE AS day_start,
        br.id AS branch_id,
        br.name AS branch_name
      FROM public.user_bookmark ub
      JOIN public.question q ON q.id = ub.question_id
      JOIN public.topic t ON t.id = q.topic_id
      JOIN matched_subjects ms ON ms.id = t.subject_id
      JOIN public.subject sub ON sub.id = ms.id
      JOIN public.branch br ON br.id = sub.branch_id
      WHERE (p_date_from IS NULL OR ub.created_at::TIMESTAMPTZ >= p_date_from)
        AND (p_date_to IS NULL OR ub.created_at::TIMESTAMPTZ <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR ub.user_id IN (SELECT id FROM matched_users)
        )
    ),
    search_rows AS (
      SELECT
        ssr.id,
        ssr.subject_id,
        ssr.created_at,
        date_trunc('day', ssr.created_at)::DATE AS day_start
      FROM public.syllabus_search_report ssr
      JOIN matched_subjects ms ON ms.id = ssr.subject_id
      WHERE (p_date_from IS NULL OR ssr.created_at >= p_date_from)
        AND (p_date_to IS NULL OR ssr.created_at <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR ssr.user_id IN (SELECT id FROM matched_users)
        )
    ),
    progress_rows AS (
      SELECT
        up.id,
        up.status,
        up.last_accessed_at,
        date_trunc('day', up.last_accessed_at::TIMESTAMPTZ)::DATE AS day_start
      FROM public.user_progress up
      JOIN public.question q ON q.id = up.question_id
      JOIN public.topic t ON t.id = q.topic_id
      JOIN matched_subjects ms ON ms.id = t.subject_id
      WHERE (p_date_from IS NULL OR up.last_accessed_at::TIMESTAMPTZ >= p_date_from)
        AND (p_date_to IS NULL OR up.last_accessed_at::TIMESTAMPTZ <= p_date_to)
        AND (
          (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
          OR up.user_id IN (SELECT id FROM matched_users)
        )
    ),
    model_slots AS (
      SELECT
        mq.subject_id,
        COUNT(*) FILTER (WHERE mq.status = 'ready')::INT AS ready_count,
        COUNT(*) FILTER (WHERE mq.status = 'failed')::INT AS failed_count,
        COUNT(*) FILTER (WHERE mq.status = 'generating')::INT AS generating_count
      FROM public.model_question_paper mq
      JOIN matched_subjects ms ON ms.id = mq.subject_id
      GROUP BY mq.subject_id
    ),
    model_status_rows AS (
      SELECT
        ps.subject_id,
        CASE
          WHEN COALESCE(m.ready_count, 0) >= 1 THEN 'ready'
          WHEN COALESCE(m.failed_count, 0) > 0 THEN 'failed'
          WHEN COALESCE(m.generating_count, 0) > 0 THEN 'generating'
          ELSE 'none'
        END AS report_status
      FROM prediction_subjects ps
      LEFT JOIN model_slots m ON m.subject_id = ps.subject_id
    ),
    marks_ready_rates AS (
      SELECT
        ps.subject_id,
        (
          SELECT (tier->>'marks_rate')::INT
          FROM jsonb_array_elements(
            COALESCE(pr.stats_analysis->'study_depth_report'->'tiers', '[]'::jsonb)
          ) AS tier
          WHERE COALESCE((tier->>'study_question_count')::INT, 0) = 40
          LIMIT 1
        ) AS hit_rate
      FROM prediction_subjects ps
      JOIN public.prediction_retrospective_report pr
        ON pr.subject_id = ps.subject_id
       AND pr.scheme_key = ''
       AND pr.latest_paper_id = ps.latest_paper_id
       AND pr.status = 'ready'
    ),
    kpi AS (
      SELECT jsonb_build_object(
        'unlock_revenue', COALESCE((SELECT SUM(item_revenue) FROM unlock_items), 0),
        'credit_revenue', COALESCE((SELECT SUM(amount_paid) FROM completed_credit_orders), 0),
        'revenue', COALESCE((SELECT SUM(item_revenue) FROM unlock_items), 0)
          + COALESCE((SELECT SUM(amount_paid) FROM completed_credit_orders), 0),
        'unlocks_sold', COALESCE((SELECT COUNT(*)::INT FROM unlock_items), 0),
        'completed_orders', COALESCE((SELECT COUNT(*)::INT FROM completed_unlock_orders), 0)
          + COALESCE((SELECT COUNT(*)::INT FROM completed_credit_orders), 0),
        'paying_users', COALESCE(
          (
            SELECT COUNT(DISTINCT user_id)::INT
            FROM (
              SELECT user_id FROM completed_unlock_orders
              UNION
              SELECT user_id FROM completed_credit_orders
            ) payers
          ),
          0
        ),
        'signups', COALESCE((SELECT COUNT(*)::INT FROM signup_rows), 0),
        'students', COALESCE((SELECT COUNT(*)::INT FROM matched_users), 0),
        'verified_students', COALESCE(
          (SELECT COUNT(*)::INT FROM matched_users WHERE is_verified = true),
          0
        ),
        'subjects', COALESCE((SELECT COUNT(*)::INT FROM matched_subjects), 0),
        'prediction_eligible', COALESCE((SELECT COUNT(*)::INT FROM prediction_subjects), 0),
        'prediction_ready', COALESCE(
          (SELECT COUNT(*)::INT FROM prediction_status_rows WHERE report_status = 'ready'),
          0
        ),
        'model_ready', COALESCE(
          (SELECT COUNT(*)::INT FROM model_status_rows WHERE report_status = 'ready'),
          0
        ),
        'completed_papers', COALESCE(
          (SELECT SUM(completed_paper_count)::INT FROM subject_paper_counts),
          0
        ),
        'ai_cost_total', COALESCE((SELECT SUM(estimated_cost) FROM ai_cost_rows), 0),
        'ai_extractions', COALESCE((SELECT COUNT(*)::INT FROM ai_cost_rows), 0),
        'ai_input_tokens', COALESCE((SELECT SUM(input_tokens)::BIGINT FROM ai_cost_rows), 0),
        'ai_output_tokens', COALESCE((SELECT SUM(output_tokens)::BIGINT FROM ai_cost_rows), 0),
        'feedback_count', COALESCE((SELECT COUNT(*)::INT FROM feedback_rows), 0),
        'payment_queries_open', COALESCE(
          (
            SELECT COUNT(*)::INT
            FROM payment_query_rows
            WHERE status IN ('pending', 'in_progress')
          ),
          0
        ),
        'bookmarks', COALESCE((SELECT COUNT(*)::INT FROM bookmark_rows), 0),
        'searches', COALESCE((SELECT COUNT(*)::INT FROM search_rows), 0),
        'progress_entries', COALESCE((SELECT COUNT(*)::INT FROM progress_rows), 0),
        'credits_sold', COALESCE(
          (SELECT SUM(credits)::INT FROM completed_credit_orders),
          0
        )
      ) AS payload
    ),
    ai_cost_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'cost', cost,
            'extractions', extractions,
            'input_tokens', input_tokens,
            'output_tokens', output_tokens
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          day_start,
          COALESCE(SUM(estimated_cost), 0)::NUMERIC AS cost,
          COUNT(*)::INT AS extractions,
          COALESCE(SUM(input_tokens), 0)::BIGINT AS input_tokens,
          COALESCE(SUM(output_tokens), 0)::BIGINT AS output_tokens
        FROM ai_cost_rows
        GROUP BY day_start
      ) days
    ),
    revenue_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'unlock_revenue', unlock_revenue,
            'credit_revenue', credit_revenue,
            'total', unlock_revenue + credit_revenue
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          day_start,
          SUM(unlock_revenue)::NUMERIC AS unlock_revenue,
          SUM(credit_revenue)::NUMERIC AS credit_revenue
        FROM (
          SELECT day_start, item_revenue AS unlock_revenue, 0::NUMERIC AS credit_revenue
          FROM unlock_items
          UNION ALL
          SELECT day_start, 0::NUMERIC, amount_paid
          FROM completed_credit_orders
        ) blended
        GROUP BY day_start
      ) days
    ),
    hot_subjects AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'subject_id', subject_id,
            'subject_name', subject_name,
            'canonical_name', canonical_name,
            'branch_name', branch_name,
            'unlock_count', unlock_count,
            'revenue', revenue
          )
          ORDER BY unlock_count DESC, revenue DESC, subject_name
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          ui.subject_id,
          COALESCE(sub.full_name, sub.canonical_name) AS subject_name,
          sub.canonical_name,
          br.name AS branch_name,
          COUNT(*)::INT AS unlock_count,
          COALESCE(SUM(ui.item_revenue), 0)::NUMERIC AS revenue
        FROM unlock_items ui
        JOIN public.subject sub ON sub.id = ui.subject_id
        JOIN public.branch br ON br.id = sub.branch_id
        GROUP BY ui.subject_id, sub.full_name, sub.canonical_name, br.name
        ORDER BY unlock_count DESC, revenue DESC, subject_name
        LIMIT v_hot_limit
      ) ranked
    ),
    unlocks_by_branch AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'branch_id', branch_id,
            'branch_name', branch_name,
            'unlock_count', unlock_count,
            'revenue', revenue
          )
          ORDER BY revenue DESC, unlock_count DESC, branch_name
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          br.id AS branch_id,
          br.name AS branch_name,
          COUNT(*)::INT AS unlock_count,
          COALESCE(SUM(ui.item_revenue), 0)::NUMERIC AS revenue
        FROM unlock_items ui
        JOIN public.subject sub ON sub.id = ui.subject_id
        JOIN public.branch br ON br.id = sub.branch_id
        GROUP BY br.id, br.name
      ) grouped
    ),
    signups_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'signups', signups
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT day_start, COUNT(*)::INT AS signups
        FROM signup_rows
        GROUP BY day_start
      ) days
    ),
    order_status_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'status', status,
            'label', INITCAP(status),
            'count', order_count
          )
          ORDER BY order_count DESC, status
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT status, COUNT(*)::INT AS order_count
        FROM unlock_orders_in_range
        GROUP BY status
      ) grouped
    ),
    discount_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'discount_percent', discount_percent,
            'label', CASE
              WHEN discount_percent = 0 THEN 'No discount'
              ELSE discount_percent::TEXT || '%'
            END,
            'order_count', order_count,
            'revenue', revenue
          )
          ORDER BY discount_percent
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          COALESCE(discount_percent, 0)::NUMERIC AS discount_percent,
          COUNT(*)::INT AS order_count,
          COALESCE(SUM(amount_paid), 0)::NUMERIC AS revenue
        FROM completed_unlock_orders
        GROUP BY COALESCE(discount_percent, 0)
      ) grouped
    ),
    users_by_semester AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'semester', semester,
            'label', 'Sem ' || semester::TEXT,
            'students', student_count
          )
          ORDER BY semester
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          COALESCE(current_sem, 0)::INT AS semester,
          COUNT(*)::INT AS student_count
        FROM matched_users
        WHERE p_subject_ids IS NULL
        GROUP BY COALESCE(current_sem, 0)
      ) grouped
    ),
    verification_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'key', key,
            'label', label,
            'count', student_count
          )
          ORDER BY key
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          CASE WHEN is_verified THEN 'verified' ELSE 'unverified' END AS key,
          CASE WHEN is_verified THEN 'Verified' ELSE 'Unverified' END AS label,
          COUNT(*)::INT AS student_count
        FROM matched_users
        WHERE p_subject_ids IS NULL
        GROUP BY is_verified
      ) grouped
    ),
    papers_by_semester AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'semester', semester,
            'label', 'Sem ' || semester::TEXT,
            'papers', paper_count,
            'subjects', subject_count
          )
          ORDER BY semester
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          sa.semester,
          COUNT(DISTINCT qp.id)::INT AS paper_count,
          COUNT(DISTINCT sa.subject_id)::INT AS subject_count
        FROM matched_subjects ms
        JOIN public.subject_alias sa ON sa.subject_id = ms.id
        JOIN public.question_paper qp ON qp.subject_alias_id = sa.id
        WHERE qp.processing_status = 'completed'
          AND (p_semesters IS NULL OR sa.semester = ANY(p_semesters))
        GROUP BY sa.semester
      ) grouped
    ),
    paper_depth_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'key', band_key,
            'label', band_label,
            'count', subject_count
          )
          ORDER BY sort_order
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          band_key,
          band_label,
          sort_order,
          COUNT(*)::INT AS subject_count
        FROM (
          SELECT
            CASE
              WHEN completed_paper_count = 0 THEN 'none'
              WHEN completed_paper_count <= 4 THEN 'thin'
              ELSE 'ready'
            END AS band_key,
            CASE
              WHEN completed_paper_count = 0 THEN 'No papers'
              WHEN completed_paper_count <= 4 THEN '1–4 papers'
              ELSE '5+ papers'
            END AS band_label,
            CASE
              WHEN completed_paper_count = 0 THEN 1
              WHEN completed_paper_count <= 4 THEN 2
              ELSE 3
            END AS sort_order
          FROM subject_paper_counts
        ) banded
        GROUP BY band_key, band_label, sort_order
      ) grouped
    ),
    prediction_coverage AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'status', status_key,
            'label', status_label,
            'count', subject_count
          )
          ORDER BY sort_order
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          status_key,
          status_label,
          sort_order,
          COUNT(*)::INT AS subject_count
        FROM (
          SELECT
            CASE
              WHEN report_status = 'ready' THEN 'ready'
              WHEN report_status = 'failed' THEN 'failed'
              WHEN report_status = 'generating' THEN 'generating'
              ELSE 'none'
            END AS status_key,
            CASE
              WHEN report_status = 'ready' THEN 'Ready'
              WHEN report_status = 'failed' THEN 'Failed'
              WHEN report_status = 'generating' THEN 'Generating'
              ELSE 'Not generated'
            END AS status_label,
            CASE
              WHEN report_status = 'ready' THEN 1
              WHEN report_status = 'generating' THEN 2
              WHEN report_status = 'failed' THEN 3
              ELSE 4
            END AS sort_order
          FROM prediction_status_rows
        ) normalized
        GROUP BY status_key, status_label, sort_order
      ) grouped
    ),
    ratings_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'rating', rating,
            'label', rating::TEXT || '★',
            'count', rating_count
          )
          ORDER BY rating
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          r.rating::INT AS rating,
          COUNT(*)::INT AS rating_count
        FROM public.user_app_rating r
        WHERE (p_date_from IS NULL OR r.created_at >= p_date_from)
          AND (p_date_to IS NULL OR r.created_at <= p_date_to)
          AND (
            (p_university_ids IS NULL AND p_program_ids IS NULL AND p_branch_ids IS NULL AND p_semesters IS NULL)
            OR r.user_id IN (SELECT id FROM matched_users)
          )
          AND p_subject_ids IS NULL
        GROUP BY r.rating
      ) grouped
    ),
    marks_covered_histogram AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'key', band_key,
            'label', band_label,
            'count', subject_count
          )
          ORDER BY sort_order
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          band_key,
          band_label,
          sort_order,
          COUNT(*)::INT AS subject_count
        FROM (
          SELECT
            CASE
              WHEN hit_rate IS NULL THEN 'unknown'
              WHEN hit_rate <= 20 THEN '0-20'
              WHEN hit_rate <= 40 THEN '21-40'
              WHEN hit_rate <= 60 THEN '41-60'
              WHEN hit_rate <= 80 THEN '61-80'
              ELSE '81-100'
            END AS band_key,
            CASE
              WHEN hit_rate IS NULL THEN 'Unknown'
              WHEN hit_rate <= 20 THEN '0–20%'
              WHEN hit_rate <= 40 THEN '21–40%'
              WHEN hit_rate <= 60 THEN '41–60%'
              WHEN hit_rate <= 80 THEN '61–80%'
              ELSE '81–100%'
            END AS band_label,
            CASE
              WHEN hit_rate IS NULL THEN 6
              WHEN hit_rate <= 20 THEN 1
              WHEN hit_rate <= 40 THEN 2
              WHEN hit_rate <= 60 THEN 3
              WHEN hit_rate <= 80 THEN 4
              ELSE 5
            END AS sort_order
          FROM marks_ready_rates
        ) banded
        GROUP BY band_key, band_label, sort_order
      ) grouped
    ),
    model_paper_coverage AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'status', status_key,
            'label', status_label,
            'count', subject_count
          )
          ORDER BY sort_order
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          status_key,
          status_label,
          sort_order,
          COUNT(*)::INT AS subject_count
        FROM (
          SELECT
            CASE
              WHEN report_status = 'ready' THEN 'ready'
              WHEN report_status = 'failed' THEN 'failed'
              WHEN report_status = 'generating' THEN 'generating'
              ELSE 'none'
            END AS status_key,
            CASE
              WHEN report_status = 'ready' THEN 'Ready'
              WHEN report_status = 'failed' THEN 'Failed'
              WHEN report_status = 'generating' THEN 'Generating'
              ELSE 'Not generated'
            END AS status_label,
            CASE
              WHEN report_status = 'ready' THEN 1
              WHEN report_status = 'generating' THEN 2
              WHEN report_status = 'failed' THEN 3
              ELSE 4
            END AS sort_order
          FROM model_status_rows
        ) normalized
        GROUP BY status_key, status_label, sort_order
      ) grouped
    ),
    feedback_by_category AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'key', category,
            'label', INITCAP(REPLACE(category, '_', ' ')),
            'count', feedback_count
          )
          ORDER BY feedback_count DESC, category
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT category, COUNT(*)::INT AS feedback_count
        FROM feedback_rows
        GROUP BY category
      ) grouped
    ),
    feedback_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'count', feedback_count
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT day_start, COUNT(*)::INT AS feedback_count
        FROM feedback_rows
        GROUP BY day_start
      ) days
    ),
    payment_query_status_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'status', status,
            'label', INITCAP(REPLACE(status, '_', ' ')),
            'count', query_count
          )
          ORDER BY query_count DESC, status
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT status, COUNT(*)::INT AS query_count
        FROM payment_query_rows
        GROUP BY status
      ) grouped
    ),
    payment_query_category_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'key', category,
            'label', INITCAP(REPLACE(category, '_', ' ')),
            'count', query_count
          )
          ORDER BY query_count DESC, category
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT category, COUNT(*)::INT AS query_count
        FROM payment_query_rows
        GROUP BY category
      ) grouped
    ),
    bookmarks_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'count', bookmark_count
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT day_start, COUNT(*)::INT AS bookmark_count
        FROM bookmark_rows
        GROUP BY day_start
      ) days
    ),
    bookmarks_by_branch AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'branch_id', branch_id,
            'branch_name', branch_name,
            'label', branch_name,
            'count', bookmark_count
          )
          ORDER BY bookmark_count DESC, branch_name
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT branch_id, branch_name, COUNT(*)::INT AS bookmark_count
        FROM bookmark_rows
        GROUP BY branch_id, branch_name
      ) grouped
    ),
    search_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'searches', search_count
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT day_start, COUNT(*)::INT AS search_count
        FROM search_rows
        GROUP BY day_start
      ) days
    ),
    credit_pack_trend AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'period', to_char(day_start, 'YYYY-MM-DD'),
            'label', to_char(day_start, 'DD Mon'),
            'packs', pack_count,
            'credits_sold', credits_sold,
            'revenue', revenue
          )
          ORDER BY day_start
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT
          day_start,
          COUNT(*)::INT AS pack_count,
          COALESCE(SUM(credits), 0)::INT AS credits_sold,
          COALESCE(SUM(amount_paid), 0)::NUMERIC AS revenue
        FROM completed_credit_orders
        GROUP BY day_start
      ) days
    ),
    progress_status_mix AS (
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'status', status,
            'label', INITCAP(status),
            'count', progress_count
          )
          ORDER BY
            CASE status
              WHEN 'viewed' THEN 1
              WHEN 'practiced' THEN 2
              WHEN 'mastered' THEN 3
              ELSE 4
            END
        ),
        '[]'::jsonb
      ) AS payload
      FROM (
        SELECT status, COUNT(*)::INT AS progress_count
        FROM progress_rows
        GROUP BY status
      ) grouped
    )
    SELECT jsonb_build_object(
      'kpis', (SELECT payload FROM kpi),
      'revenue_trend', (SELECT payload FROM revenue_trend),
      'hot_subjects', (SELECT payload FROM hot_subjects),
      'unlocks_by_branch', (SELECT payload FROM unlocks_by_branch),
      'signups_trend', (SELECT payload FROM signups_trend),
      'order_status_mix', (SELECT payload FROM order_status_mix),
      'discount_mix', (SELECT payload FROM discount_mix),
      'users_by_semester', (SELECT payload FROM users_by_semester),
      'verification_mix', (SELECT payload FROM verification_mix),
      'papers_by_semester', (SELECT payload FROM papers_by_semester),
      'paper_depth_mix', (SELECT payload FROM paper_depth_mix),
      'prediction_coverage', (SELECT payload FROM prediction_coverage),
      'ratings_mix', (SELECT payload FROM ratings_mix),
      'ai_cost_trend', (SELECT payload FROM ai_cost_trend),
      'marks_covered_histogram', (SELECT payload FROM marks_covered_histogram),
      'model_paper_coverage', (SELECT payload FROM model_paper_coverage),
      'feedback_by_category', (SELECT payload FROM feedback_by_category),
      'feedback_trend', (SELECT payload FROM feedback_trend),
      'payment_query_status_mix', (SELECT payload FROM payment_query_status_mix),
      'payment_query_category_mix', (SELECT payload FROM payment_query_category_mix),
      'bookmarks_trend', (SELECT payload FROM bookmarks_trend),
      'bookmarks_by_branch', (SELECT payload FROM bookmarks_by_branch),
      'search_trend', (SELECT payload FROM search_trend),
      'credit_pack_trend', (SELECT payload FROM credit_pack_trend),
      'progress_status_mix', (SELECT payload FROM progress_status_mix)
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_insights_overview(UUID[], UUID[], UUID[], UUID[], INT[], TIMESTAMPTZ, TIMESTAMPTZ, INT) TO authenticated;


-- ============================================================
-- Student VTU results (USN lookup + semester upsert + peer ranks)
-- ============================================================

ALTER TABLE public.student_result_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_result_semester ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_result_subject ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anyone_read_result_profiles" ON public.student_result_profile;
CREATE POLICY "anyone_read_result_profiles"
  ON public.student_result_profile FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "anyone_read_result_semesters" ON public.student_result_semester;
CREATE POLICY "anyone_read_result_semesters"
  ON public.student_result_semester FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "anyone_read_result_subjects" ON public.student_result_subject;
CREATE POLICY "anyone_read_result_subjects"
  ON public.student_result_subject FOR SELECT TO authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public.normalize_usn(p_usn TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(trim(COALESCE(p_usn, '')), '[^A-Za-z0-9]', '', 'g'));
$$;

CREATE OR REPLACE FUNCTION public.vtu_grade_points(p_grade TEXT)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  g TEXT := upper(trim(COALESCE(p_grade, '')));
BEGIN
  RETURN CASE g
    WHEN 'O' THEN 10
    WHEN 'S' THEN 10
    WHEN 'A+' THEN 9
    WHEN 'A' THEN 8
    WHEN 'B+' THEN 7
    WHEN 'B' THEN 6
    WHEN 'C' THEN 5
    WHEN 'P' THEN 4
    WHEN 'E' THEN 4
    WHEN 'F' THEN 0
    WHEN 'X' THEN 0
    WHEN 'I' THEN 0
    WHEN 'W' THEN 0
    ELSE NULL
  END;
END;
$$;

CREATE OR REPLACE FUNCTION public.recompute_student_result_profile(p_profile_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cgpa NUMERIC(4, 2);
  v_backlogs INT;
BEGIN
  SELECT
    CASE
      WHEN COALESCE(SUM(s.total_credits), 0) > 0
        THEN ROUND((SUM(s.sgpa * s.total_credits) / SUM(s.total_credits))::NUMERIC, 2)
      ELSE NULL
    END
  INTO v_cgpa
  FROM public.student_result_semester s
  WHERE s.profile_id = p_profile_id
    AND s.sgpa IS NOT NULL
    AND s.total_credits > 0;

  SELECT COUNT(*)::INT
  INTO v_backlogs
  FROM public.student_result_subject sub
  JOIN public.student_result_semester sem ON sem.id = sub.semester_id
  WHERE sem.profile_id = p_profile_id
    AND upper(trim(sub.grade)) IN ('F', 'X', 'I', 'W');

  UPDATE public.student_result_profile
  SET
    cgpa = v_cgpa,
    backlog_count = COALESCE(v_backlogs, 0),
    updated_at = now()
  WHERE id = p_profile_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_student_result(p_usn TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_usn TEXT := public.normalize_usn(p_usn);
  v_profile public.student_result_profile%ROWTYPE;
  v_semesters JSONB;
  v_active_sem INT;
  v_active_sgpa NUMERIC(4, 2);
  v_rank INT;
  v_cohort INT;
  v_percentile NUMERIC(5, 1);
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;

  IF v_usn IS NULL OR length(v_usn) < 10 THEN
    RAISE EXCEPTION 'Enter a valid USN.';
  END IF;

  SELECT *
  INTO v_profile
  FROM public.student_result_profile
  WHERE usn_normalized = v_usn;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'usn', v_usn,
      'can_edit', true
    );
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', sem.id,
        'semester', sem.semester,
        'sgpa', sem.sgpa,
        'exam_session', sem.exam_session,
        'total_credits', sem.total_credits,
        'subjects', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', sub.id,
              'subject_code', sub.subject_code,
              'subject_name', sub.subject_name,
              'credits', sub.credits,
              'grade', sub.grade,
              'grade_points', sub.grade_points
            )
            ORDER BY sub.sort_order, sub.subject_code
          )
          FROM public.student_result_subject sub
          WHERE sub.semester_id = sem.id
        ), '[]'::jsonb)
      )
      ORDER BY sem.semester
    ),
    '[]'::jsonb
  )
  INTO v_semesters
  FROM public.student_result_semester sem
  WHERE sem.profile_id = v_profile.id;

  SELECT sem.semester, sem.sgpa
  INTO v_active_sem, v_active_sgpa
  FROM public.student_result_semester sem
  WHERE sem.profile_id = v_profile.id
  ORDER BY sem.semester DESC
  LIMIT 1;

  IF v_active_sem IS NOT NULL
     AND v_active_sgpa IS NOT NULL
     AND COALESCE(v_profile.college_code, '') <> ''
     AND COALESCE(v_profile.branch_code, '') <> ''
  THEN
    WITH cohort AS (
      SELECT
        p.id,
        s.sgpa,
        RANK() OVER (ORDER BY s.sgpa DESC NULLS LAST) AS rnk,
        COUNT(*) OVER () AS cohort_size
      FROM public.student_result_profile p
      JOIN public.student_result_semester s
        ON s.profile_id = p.id
       AND s.semester = v_active_sem
       AND s.sgpa IS NOT NULL
      WHERE upper(COALESCE(p.college_code, '')) = upper(v_profile.college_code)
        AND upper(COALESCE(p.branch_code, '')) = upper(v_profile.branch_code)
    )
    SELECT rnk::INT, cohort_size::INT
    INTO v_rank, v_cohort
    FROM cohort
    WHERE id = v_profile.id;

    IF v_cohort IS NOT NULL AND v_cohort > 0 AND v_rank IS NOT NULL THEN
      v_percentile := ROUND((((v_cohort - v_rank + 1)::NUMERIC / v_cohort) * 100)::NUMERIC, 1);
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'found', true,
    'can_edit', (v_profile.user_id IS NULL OR v_profile.user_id = v_uid),
    'is_owner', (v_profile.user_id = v_uid),
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'usn', v_profile.usn,
      'full_name', v_profile.full_name,
      'college_code', v_profile.college_code,
      'college_name', v_profile.college_name,
      'branch_code', v_profile.branch_code,
      'branch_name', v_profile.branch_name,
      'scheme_label', v_profile.scheme_label,
      'cgpa', v_profile.cgpa,
      'backlog_count', v_profile.backlog_count,
      'updated_at', v_profile.updated_at
    ),
    'semesters', v_semesters,
    'active_semester', v_active_sem,
    'active_sgpa', v_active_sgpa,
    'rank', jsonb_build_object(
      'class_rank', v_rank,
      'cohort_size', v_cohort,
      'percentile', v_percentile
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.lookup_student_result(TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.upsert_my_result_semester(
  p_usn TEXT,
  p_full_name TEXT,
  p_semester INT,
  p_subjects JSONB,
  p_college_code TEXT DEFAULT NULL,
  p_college_name TEXT DEFAULT NULL,
  p_branch_code TEXT DEFAULT NULL,
  p_branch_name TEXT DEFAULT NULL,
  p_scheme_label TEXT DEFAULT NULL,
  p_exam_session TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_usn TEXT := public.normalize_usn(p_usn);
  v_name TEXT := trim(COALESCE(p_full_name, ''));
  v_profile_id UUID;
  v_owner UUID;
  v_semester_id UUID;
  v_subject JSONB;
  v_idx INT := 0;
  v_credits NUMERIC;
  v_points NUMERIC;
  v_credit_sum NUMERIC := 0;
  v_weighted NUMERIC := 0;
  v_sgpa NUMERIC(4, 2);
  v_grade TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in required.';
  END IF;

  IF v_usn IS NULL OR v_usn !~ '^[1-9][A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{3}$' THEN
    RAISE EXCEPTION 'USN must look like 4JN25EC074.';
  END IF;

  IF v_name = '' OR char_length(v_name) < 2 THEN
    RAISE EXCEPTION 'Enter the student name as on the marksheet.';
  END IF;

  IF p_semester IS NULL OR p_semester < 1 OR p_semester > 8 THEN
    RAISE EXCEPTION 'Semester must be between 1 and 8.';
  END IF;

  IF p_subjects IS NULL OR jsonb_typeof(p_subjects) <> 'array' OR jsonb_array_length(p_subjects) = 0 THEN
    RAISE EXCEPTION 'Add at least one subject with a grade.';
  END IF;

  SELECT id, user_id
  INTO v_profile_id, v_owner
  FROM public.student_result_profile
  WHERE usn_normalized = v_usn;

  IF v_profile_id IS NOT NULL AND v_owner IS NOT NULL AND v_owner <> v_uid THEN
    RAISE EXCEPTION 'This USN is already claimed by another Smart Score account.';
  END IF;

  IF v_profile_id IS NULL THEN
    INSERT INTO public.student_result_profile (
      usn, usn_normalized, full_name, college_code, college_name,
      branch_code, branch_name, scheme_label, user_id
    ) VALUES (
      v_usn, v_usn, v_name,
      NULLIF(upper(trim(COALESCE(p_college_code, ''))), ''),
      NULLIF(trim(COALESCE(p_college_name, '')), ''),
      NULLIF(upper(trim(COALESCE(p_branch_code, ''))), ''),
      NULLIF(trim(COALESCE(p_branch_name, '')), ''),
      NULLIF(trim(COALESCE(p_scheme_label, '')), ''),
      v_uid
    )
    RETURNING id INTO v_profile_id;
  ELSE
    UPDATE public.student_result_profile
    SET
      full_name = v_name,
      college_code = COALESCE(NULLIF(upper(trim(COALESCE(p_college_code, ''))), ''), college_code),
      college_name = COALESCE(NULLIF(trim(COALESCE(p_college_name, '')), ''), college_name),
      branch_code = COALESCE(NULLIF(upper(trim(COALESCE(p_branch_code, ''))), ''), branch_code),
      branch_name = COALESCE(NULLIF(trim(COALESCE(p_branch_name, '')), ''), branch_name),
      scheme_label = COALESCE(NULLIF(trim(COALESCE(p_scheme_label, '')), ''), scheme_label),
      user_id = COALESCE(user_id, v_uid),
      updated_at = now()
    WHERE id = v_profile_id;
  END IF;

  UPDATE public.app_user
  SET usn = v_usn, updated_at = now()
  WHERE id = v_uid
    AND (usn IS NULL OR public.normalize_usn(usn) = v_usn);

  INSERT INTO public.student_result_semester (
    profile_id, semester, exam_session, sgpa, total_credits
  ) VALUES (
    v_profile_id, p_semester, NULLIF(trim(COALESCE(p_exam_session, '')), ''), NULL, 0
  )
  ON CONFLICT (profile_id, semester) DO UPDATE
  SET
    exam_session = COALESCE(EXCLUDED.exam_session, student_result_semester.exam_session),
    updated_at = now()
  RETURNING id INTO v_semester_id;

  DELETE FROM public.student_result_subject WHERE semester_id = v_semester_id;

  FOR v_subject IN SELECT * FROM jsonb_array_elements(p_subjects)
  LOOP
    v_grade := upper(trim(COALESCE(v_subject->>'grade', '')));
    v_points := public.vtu_grade_points(v_grade);
    IF v_points IS NULL THEN
      RAISE EXCEPTION 'Unsupported grade "%". Use O/S/A+/A/B+/B/C/P/F.', v_grade;
    END IF;

    v_credits := COALESCE((v_subject->>'credits')::NUMERIC, 0);
    IF v_credits < 0 OR v_credits > 20 THEN
      RAISE EXCEPTION 'Credits must be between 0 and 20.';
    END IF;

    IF trim(COALESCE(v_subject->>'subject_code', '')) = ''
       OR trim(COALESCE(v_subject->>'subject_name', '')) = '' THEN
      RAISE EXCEPTION 'Each subject needs a code and name.';
    END IF;

    INSERT INTO public.student_result_subject (
      semester_id, subject_code, subject_name, credits, grade, grade_points, sort_order
    ) VALUES (
      v_semester_id,
      upper(trim(v_subject->>'subject_code')),
      trim(v_subject->>'subject_name'),
      v_credits,
      v_grade,
      v_points,
      v_idx
    );

    v_credit_sum := v_credit_sum + v_credits;
    v_weighted := v_weighted + (v_points * v_credits);
    v_idx := v_idx + 1;
  END LOOP;

  IF v_credit_sum > 0 THEN
    v_sgpa := ROUND((v_weighted / v_credit_sum)::NUMERIC, 2);
  ELSE
    v_sgpa := NULL;
  END IF;

  UPDATE public.student_result_semester
  SET sgpa = v_sgpa, total_credits = v_credit_sum, updated_at = now()
  WHERE id = v_semester_id;

  PERFORM public.recompute_student_result_profile(v_profile_id);

  RETURN public.lookup_student_result(v_usn);
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_my_result_semester(
  TEXT, TEXT, INT, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_result_usn()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_usn TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT public.normalize_usn(usn) INTO v_usn
  FROM public.app_user
  WHERE id = v_uid;

  IF v_usn IS NOT NULL AND v_usn <> '' THEN
    RETURN v_usn;
  END IF;

  SELECT usn_normalized INTO v_usn
  FROM public.student_result_profile
  WHERE user_id = v_uid
  ORDER BY updated_at DESC
  LIMIT 1;

  RETURN v_usn;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_result_usn() TO authenticated;


-- ============================================================
-- (f) Seed the first admin
-- ============================================================
-- This only takes effect if vijaydesignweb@gmail.com has already
-- signed in at least once (so their app_user row exists — it's
-- created on first login, not at auth signup time). If they haven't
-- signed in yet, this UPDATE affects 0 rows and needs to be re-run
-- after their first login.
UPDATE public.app_user
SET is_admin = true
WHERE id = (SELECT id FROM auth.users WHERE email = 'vijaydesignweb@gmail.com');
