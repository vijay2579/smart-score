-- ============================================================
-- Smart Score — full permissions, from scratch (grants + RLS)
--
-- Run this AFTER 01_schema.sql, against the same fresh database.
-- Split out from the structure file so a low-privilege role can
-- never accidentally run GRANT/ALTER statements while re-running
-- just the table definitions, and so the two concerns (what exists
-- vs who can touch it) are easy to reason about independently.
--
-- Run in the Supabase SQL editor (Dashboard -> SQL Editor, role set
-- to "postgres") — a low-privilege role cannot run GRANT/ALTER.
--
-- This is NOT one of the incremental migrations in
-- supabase/migrations/ — it's a from-scratch snapshot of the same
-- end state those migrations produce on a live database.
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
GRANT SELECT ON public.question_appearance TO authenticated;
GRANT SELECT ON public.question_solution TO authenticated;

-- Read-only cache of AI-generated model papers, same as every other
-- content/catalog table — all writes happen via the service-role-
-- only generate-model-papers Edge Function.
GRANT SELECT ON public.model_question_paper TO authenticated;

-- Views are separate grantable objects from their underlying tables.
GRANT SELECT ON public.question_with_appearances TO authenticated;

-- Student profile + its catalog dropdowns.
GRANT SELECT, INSERT, UPDATE ON public.app_user TO authenticated;

-- Per-user tables — RLS (below) restricts rows to auth.uid(), but the
-- table-level grant still has to exist for those policies to ever be
-- reachable at all.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_bookmark TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_progress TO authenticated;
GRANT SELECT, INSERT ON public.content_report TO authenticated;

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

-- pricing_discount_tier: every authenticated user can read the tier
-- ladder (the checkout modal needs it to preview "buy N subjects
-- together, save X%"); RLS below restricts writes to admins only.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pricing_discount_tier TO authenticated;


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


-- ── Syllabus-search credits ──────────────────────────────────
GRANT SELECT ON public.search_credit_pack TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.search_credit_pack TO authenticated;
GRANT SELECT ON public.user_search_credit TO authenticated;
GRANT SELECT ON public.search_credit_order TO authenticated;

ALTER TABLE public.search_credit_pack ENABLE ROW LEVEL SECURITY;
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

DROP POLICY IF EXISTS "own_search_credits" ON public.user_search_credit;
CREATE POLICY "own_search_credits"
  ON public.user_search_credit FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "own_credit_orders" ON public.search_credit_order;
CREATE POLICY "own_credit_orders"
  ON public.search_credit_order FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.get_my_search_credits()
RETURNS TABLE (
  balance INTEGER,
  included_granted INTEGER,
  included_limit INTEGER,
  is_paid_user BOOLEAN,
  is_admin BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_admin BOOLEAN := false;
  v_is_paid BOOLEAN := false;
  v_limit INTEGER := 1;
  v_row public.user_search_credit%ROWTYPE;
  v_delta INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COALESCE(au.is_admin, false) INTO v_is_admin
  FROM public.app_user au
  WHERE au.id = v_uid;

  IF v_is_admin THEN
    RETURN QUERY SELECT 999999, 0, 0, true, true;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.subscription s
    WHERE s.user_id = v_uid
      AND s.status = 'active'
      AND s.expires_at > now()
  ) INTO v_is_paid;

  v_limit := CASE WHEN v_is_paid THEN 5 ELSE 1 END;

  INSERT INTO public.user_search_credit (user_id, balance, included_granted, updated_at)
  VALUES (v_uid, 0, 0, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.user_search_credit WHERE user_id = v_uid FOR UPDATE;

  IF v_row.included_granted < v_limit THEN
    v_delta := v_limit - v_row.included_granted;
    UPDATE public.user_search_credit
    SET
      balance = balance + v_delta,
      included_granted = v_limit,
      updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_row;
  END IF;

  RETURN QUERY SELECT v_row.balance, v_row.included_granted, v_limit, v_is_paid, false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_search_credits() TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_search_credit()
RETURNS TABLE (ok BOOLEAN, balance INTEGER)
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

  IF COALESCE((SELECT is_admin FROM public.app_user WHERE id = v_uid), false) THEN
    RETURN QUERY SELECT true, 999999;
    RETURN;
  END IF;

  UPDATE public.user_search_credit usc
  SET balance = usc.balance - 1, updated_at = now()
  WHERE usc.user_id = v_uid
    AND usc.balance > 0
  RETURNING usc.balance INTO v_balance;

  IF FOUND THEN
    RETURN QUERY SELECT true, v_balance;
  ELSE
    RETURN QUERY SELECT false, 0;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_search_credit() TO authenticated;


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
