-- ============================================================
-- Smart Score — full schema, from scratch (structure only)
--
-- Fresh install / full reset:
--   1. Run this file (01_schema.sql)
--   2. Run 02_permissions.sql
-- against a brand-new Supabase project or a fully reset database.
--
-- Existing live database (incremental update):
--   Apply only the new/changed sections from this file, then any matching
--   grants/policies from 02_permissions.sql for those objects.
--
-- This file is PURE STRUCTURE — extensions, tables, indexes, seeds,
-- the search-vector trigger, ingestion RPCs, the convenience view,
-- and the model-papers cache table + storage bucket.
--
-- No GRANTs, no RLS, no policies, no is_admin_user() / credit RPCs —
-- those live in 02_permissions.sql.
--
-- Keep this file in sync whenever tables or indexes change.
-- ============================================================


-- ============================================================
-- 0. CLEANUP: DROP EXISTING STRUCTURES (Safe Reset Cascade)
-- ============================================================
DROP VIEW IF EXISTS question_with_appearances CASCADE;
DROP FUNCTION IF EXISTS process_question_paper(UUID, UUID, UUID, JSONB) CASCADE;
DROP FUNCTION IF EXISTS claim_question_paper_for_processing(UUID) CASCADE;
DROP FUNCTION IF EXISTS update_question_search() CASCADE;
DROP FUNCTION IF EXISTS public.complete_search_credit_order(UUID, UUID, TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.add_search_credits(UUID, INTEGER) CASCADE;
DROP FUNCTION IF EXISTS public.consume_search_credit_for(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.save_question_paper_comparison(UUID, TEXT, JSONB) CASCADE;
DROP FUNCTION IF EXISTS public.consume_search_credit() CASCADE;
DROP FUNCTION IF EXISTS public.deactivate_expired_syllabus_search_reports() CASCADE;
DROP FUNCTION IF EXISTS public.get_my_search_credits() CASCADE;
DROP FUNCTION IF EXISTS public.apply_default_subject_pricing() CASCADE;
DROP FUNCTION IF EXISTS public.seed_default_vtu_schemes_for_program(UUID, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.trg_seed_default_vtu_schemes() CASCADE;
DROP TABLE IF EXISTS student_result_subject CASCADE;
DROP TABLE IF EXISTS student_result_semester CASCADE;
DROP TABLE IF EXISTS student_result_profile CASCADE;
DROP TABLE IF EXISTS paper_processing_issue CASCADE;
DROP TABLE IF EXISTS prediction_retrospective_report CASCADE;
DROP TABLE IF EXISTS model_question_paper CASCADE;
DROP TABLE IF EXISTS ai_extraction_result CASCADE;
DROP TABLE IF EXISTS user_progress CASCADE;
DROP TABLE IF EXISTS user_payment_query CASCADE;
DROP TABLE IF EXISTS user_feedback CASCADE;
DROP TABLE IF EXISTS user_app_rating CASCADE;
DROP TABLE IF EXISTS content_report CASCADE;
DROP TABLE IF EXISTS search_credit_order CASCADE;
DROP TABLE IF EXISTS user_search_credit CASCADE;
DROP TABLE IF EXISTS search_credit_pack CASCADE;
DROP TABLE IF EXISTS search_credit_settings CASCADE;
DROP TABLE IF EXISTS paywall_settings CASCADE;
DROP TABLE IF EXISTS security_settings CASCADE;
DROP TABLE IF EXISTS subject_pricing CASCADE;
DROP TABLE IF EXISTS subject_pricing_defaults CASCADE;
DROP TABLE IF EXISTS pricing_discount_tier CASCADE;
DROP TABLE IF EXISTS ai_processing_log CASCADE;
DROP TABLE IF EXISTS question_paper_comparison_report CASCADE;
DROP TABLE IF EXISTS syllabus_search_report CASCADE;
DROP TABLE IF EXISTS user_bookmark CASCADE;
DROP TABLE IF EXISTS subscription CASCADE;
DROP TABLE IF EXISTS payment_order_item CASCADE;
DROP TABLE IF EXISTS payment_order CASCADE;
DROP TABLE IF EXISTS security_event CASCADE;
DROP TABLE IF EXISTS user_device CASCADE;
DROP TABLE IF EXISTS app_user CASCADE;
DROP TABLE IF EXISTS engineering_colleges CASCADE;
DROP TABLE IF EXISTS question_solution CASCADE;
DROP TABLE IF EXISTS question_appearance CASCADE;
DROP TABLE IF EXISTS question_paper CASCADE;
DROP TABLE IF EXISTS question CASCADE;
DROP TABLE IF EXISTS topic CASCADE;
DROP TABLE IF EXISTS subject_alias CASCADE;
DROP TABLE IF EXISTS subject CASCADE;
DROP TABLE IF EXISTS scheme CASCADE;
DROP TABLE IF EXISTS branch CASCADE;
DROP TABLE IF EXISTS program CASCADE;
DROP TABLE IF EXISTS university CASCADE;

-- Note: no question_media table — figures are viewed via
-- question_paper.pdf_url (the original PDF), not stored as
-- separate cropped images.

-- pgvector extension required for embedding-based semantic
-- duplicate detection (see SECTION 2 and the RPC at the bottom).
CREATE EXTENSION IF NOT EXISTS vector;

-- pgcrypto backs gen_random_uuid(), used by every UUID primary key
-- below as well as the model_question_paper cache table further
-- down — declared once, up top, instead of a second time right
-- before that table.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. CORE ACADEMIC TABLES
-- ============================================================

CREATE TABLE university (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    short_name VARCHAR(20) UNIQUE NOT NULL,
    state VARCHAR(100),
    country VARCHAR(100) DEFAULT 'India',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE program (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    university_id UUID NOT NULL REFERENCES university(id),
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) NOT NULL,
    duration_years SMALLINT NOT NULL,
    level VARCHAR(5) NOT NULL CHECK(level IN ('UG','PG')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(university_id, code)
);

CREATE TABLE branch (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    program_id UUID NOT NULL REFERENCES program(id),
    name VARCHAR(100) NOT NULL,
    code VARCHAR(20) NOT NULL,
    -- Marks a pseudo-branch (e.g. code "COMMON") whose subjects are
    -- shared across every real branch in the program — typically 1st
    -- year subjects (Physics, Maths, C++, ...) taken before students
    -- specialize into CSE/ECE/etc. Subject-discovery queries (see
    -- getSubjectOptions in subjects.js) show a student subjects from
    -- BOTH their own branch_id AND any is_common branch under their
    -- program_id, instead of just their own branch.
    is_common BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(program_id, code)
);

CREATE TABLE scheme (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    university_id UUID NOT NULL REFERENCES university(id),
    program_id UUID NOT NULL REFERENCES program(id),
    -- 100, not 50 — handle-paper-upload's auto-created fallback names
    -- (e.g. "2028 Scheme (unverified)") need headroom, and this is
    -- occasionally admin-edited free text.
    name VARCHAR(100) NOT NULL,
    year_start SMALLINT NOT NULL,
    year_end SMALLINT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(university_id, program_id, name)
);

-- Auto-seeds the known VTU curriculum scheme years (2014, 2017, 2018,
-- 2021, 2022, 2025 — see handle-paper-upload's inferSchemeYearFromSubjectCode
-- for where these prefixes come from) for a single university/program, so
-- printed-subject-code inference always has a scheme row to resolve
-- against instead of falling back to "scheme_unresolved" on every paper.
-- Chains year_end across consecutive entries; only the newest is left
-- is_active/year_end=NULL (still accepting fresh admissions).
-- Callable directly for backfilling a program created before this
-- existed; also invoked automatically by the trigger below for new ones.
-- Extend v_years here (not per-call) whenever VTU announces a new scheme.
CREATE OR REPLACE FUNCTION public.seed_default_vtu_schemes_for_program(
  p_university_id UUID,
  p_program_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
  v_years SMALLINT[] := ARRAY[2014, 2017, 2018, 2021, 2022, 2025];
  v_year SMALLINT;
  v_next_year SMALLINT;
  v_idx INT;
BEGIN
  FOR v_idx IN 1..array_length(v_years, 1) LOOP
    v_year := v_years[v_idx];
    v_next_year := v_years[v_idx + 1]; -- NULL past the last element

    INSERT INTO public.scheme (university_id, program_id, name, year_start, year_end, is_active)
    VALUES (
      p_university_id,
      p_program_id,
      v_year || ' Scheme',
      v_year,
      CASE WHEN v_next_year IS NULL THEN NULL ELSE v_next_year - 1 END,
      v_next_year IS NULL
    )
    ON CONFLICT (university_id, program_id, name) DO NOTHING;
  END LOOP;
END;
$$;

-- Only fires for VTU (matched on university.short_name) — other
-- universities may have entirely different scheme years, so this
-- shouldn't silently seed VTU-specific years for them. Extend with an
-- IN (...) check here if/when another university needs its own defaults.
CREATE OR REPLACE FUNCTION public.trg_seed_default_vtu_schemes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_university_short_name VARCHAR(20);
BEGIN
  SELECT short_name INTO v_university_short_name
  FROM public.university
  WHERE id = NEW.university_id;

  IF v_university_short_name = 'VTU' THEN
    PERFORM public.seed_default_vtu_schemes_for_program(NEW.university_id, NEW.id);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_program_seed_default_schemes ON program;
CREATE TRIGGER trg_program_seed_default_schemes
  AFTER INSERT ON program
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_seed_default_vtu_schemes();

-- canonical_name: "<program_code>-<branch_code>-SEM<semester>-<subject_code>"
-- e.g. "BE-CSE-SEM4-DBMS" — see buildCanonicalName() in
-- handle-paper-upload/index.ts (truncates to fit). Live DBs created with
-- VARCHAR(60) should run:
--   ALTER TABLE subject ALTER COLUMN canonical_name TYPE VARCHAR(120);
CREATE TABLE subject (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    university_id UUID NOT NULL REFERENCES university(id),
    program_id UUID NOT NULL REFERENCES program(id),
    branch_id UUID NOT NULL REFERENCES branch(id),
    canonical_name VARCHAR(120) NOT NULL,
    full_name VARCHAR(150) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(university_id, program_id, branch_id, canonical_name)
);

-- subject_alias: NOTE — subject_code REMOVED.
-- Identity is (scheme_id, subject_id) only — never subject_code,
-- since the same subject can legitimately have differently-typed
-- codes across papers/admins, and questions/appearances never
-- depend on subject_code at all.
CREATE TABLE subject_alias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES subject(id),
    scheme_id UUID NOT NULL REFERENCES scheme(id),
    full_name VARCHAR(200) NOT NULL,
    semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 10),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(scheme_id, subject_id)
);

CREATE TABLE topic (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES subject(id),
    name VARCHAR(150) NOT NULL,
    unit_number SMALLINT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(subject_id, name)
);

-- ============================================================
-- 2. QUESTIONS & EXAM CONTENT
-- ============================================================

-- question: `embedding vector(768)` — populated by the Edge
-- Function via gemini-embedding-001 at extraction time. This is
-- the canonical "first occurrence" of a question; every later
-- paper found to be semantically the same question links here via
-- question_appearance instead of creating a new row.
-- question_hash is kept (unused by the dedup RPC below, but left
-- in place in case you want a cheap exact-text pre-filter later
-- — e.g. skip the embedding compare entirely when the hash
-- already matches verbatim).
--
-- content JSONB: structured wording — { stem, context,
-- instruction, sub_parts } — for compound questions that share a
-- setup (schema/scenario) followed by several distinct numbered
-- asks. Lets the UI render any question, simple or compound,
-- through one consistent shape instead of branching on complexity.
-- This is the CANONICAL (first-seen) structured wording — NOT
-- overwritten when a later paper links here as a duplicate, same
-- asymmetry question_text already has. question_text stays
-- populated as a flattened plain-text fallback for full-text
-- search and anything that only needs plain text.
CREATE TABLE question (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    university_id UUID NOT NULL REFERENCES university(id),
    topic_id UUID NOT NULL REFERENCES topic(id),
    question_text TEXT NOT NULL,
    content JSONB,                       -- structured { stem, context, instruction, sub_parts }
    marks SMALLINT CHECK (marks > 0), -- Altered to accept any positive integer value
    question_type VARCHAR(20) CHECK (question_type IN ('theory','numerical','diagram','definition','essay')),
    concept VARCHAR(200),
    keywords TEXT[],
    difficulty VARCHAR(20) CHECK (difficulty IN ('Easy','Medium','Hard')),
    ai_importance_score NUMERIC(5,2),
    ai_generated BOOLEAN DEFAULT TRUE,
    is_active BOOLEAN DEFAULT TRUE,
    question_hash VARCHAR(64),
    embedding VECTOR(768),               -- semantic dedup vector
    occurrence_count INTEGER NOT NULL DEFAULT 1,  -- how many papers this question (or a semantic match) has appeared in
    search_vector tsvector,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- question_paper: `file_hash` — SHA-256 of the raw PDF bytes,
-- computed by the Edge Function at processing time. Protects
-- against the same physical PDF creating a second row for the SAME
-- subject_alias (which would otherwise double-count every
-- question's occurrence_count via a duplicate question_appearance).
-- The existing UNIQUE(subject_alias_id, year, session, exam_variant)
-- only catches duplicates when metadata is entered identically —
-- file_hash catches it regardless of what year/session/filename was
-- used. Scoped per subject_alias (not global) so the same physical
-- PDF can legitimately be re-used across different subjects/branches
-- (e.g. a cross-listed elective like "10CS/IS832"). See the unique
-- partial index in SECTION 4.
--
-- storage_path: full bucket-relative path (e.g.
-- "VTU/BE/CSE/CN/cn-2022-aug.pdf"), set by handle-paper-upload.
-- file_name alone is just the basename and isn't sufficient to
-- download the object once uploads moved to a nested
-- university/program/branch/subject folder structure.
--
-- processing_error: set when processing_status = 'failed', so
-- failed papers are diagnosable from the DB instead of only from
-- Edge Function logs (which expire). Populated both by
-- parse-question-paper on extraction failures, and by
-- handle-paper-upload if the trigger call to parse-question-paper
-- itself fails (dead-letter marking).
--
-- printed_subject_code: the subject code as printed on the PDF's
-- own header (e.g. "17MAT11", "1BCS12"), extracted by Gemini —
-- distinct from the folder-derived, scheme-invariant subject code
-- used for subject resolution. Used only to infer which curriculum
-- scheme this specific paper belongs to (see handle-paper-upload's
-- scheme prefix rules) and for admin review; never used for subject
-- matching itself.
--
-- exam_variant: 'REGULAR' (default), 'MAKEUP', 'SUPPLEMENTARY',
-- 'REVALUATION', or 'SUMMER' — detected by handle-paper-upload from a
-- stamp/label on the header (e.g. "MAKE-UP EXAM") or from the scheme
-- line itself (e.g. "CBCS SCHEME - Summer Semester"). Included in the
-- UNIQUE constraint below because these re-sit/catch-up exams often
-- print the EXACT same month/year as the regular exam for the same
-- subject (the header only differs by this label) — without this
-- column that second paper would collide on
-- (subject_alias_id, year, session) and get wrongly treated as a
-- duplicate upload.
CREATE TABLE question_paper (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_alias_id UUID NOT NULL REFERENCES subject_alias(id),
    year SMALLINT NOT NULL,
    session VARCHAR(10) NOT NULL,
    exam_variant VARCHAR(20) NOT NULL DEFAULT 'REGULAR',
    pdf_url TEXT,
    file_name VARCHAR(255),
    storage_path TEXT,
    file_hash VARCHAR(64),
    total_questions INTEGER,
    printed_subject_code VARCHAR(50),
    processing_status VARCHAR(20) DEFAULT 'pending' CHECK (processing_status IN ('pending','processing','completed','failed')),
    processing_error TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(subject_alias_id, year, session, exam_variant)
);

-- question_appearance: `question_text` and `similarity_score`
-- record the exact wording used in THIS specific paper, even when
-- question_id points to an older canonical question — otherwise
-- if two papers phrased a question differently, only the
-- canonical (first-seen) wording would ever be visible.
--   - question_text: the exact as-extracted flattened wording from
--     THIS paper. This is what lets the UI display every wording
--     variant a duplicate question has appeared as.
--   - content JSONB: the structured wording — { stem,
--     context, instruction, sub_parts } — for THIS paper's exact
--     appearance. Two papers can ask the "same" underlying
--     question with different phrasing/schema; this is where that
--     per-paper structured wording lives. Set on EVERY appearance
--     (new or duplicate-linked), unlike question.content which is
--     canonical-only.
--   - similarity_score: cosine similarity vs the canonical
--     question's embedding at the time of linking. NULL for the
--     original/first appearance of a question (nothing to compare
--     against). Useful later for auditing whether the 0.93
--     threshold is too loose/tight.
--   - scheme_year: denormalized copy of the curriculum scheme year
--     (scheme.year_start) this specific paper was filed under —
--     reached via question_paper -> subject_alias -> scheme. Copied
--     here purely so "previous appearances" UI can show which
--     scheme each occurrence belongs to (e.g. two Aug/Sep 2020
--     papers for the same subject, one 2014 scheme / one 2017
--     scheme) without a 3-way join per row. Set by
--     process_question_paper() at insert time, and re-stamped in
--     bulk by admin_fix_question_paper_scheme() whenever an admin
--     corrects a paper's scheme.
--   - scheme_id: same denormalization idea as scheme_year, but the
--     actual FK — used for scheme filtering (student-facing "Scheme"
--     filter on Top Questions / Key Topics / Keyword Trends) where a
--     stable identity is needed rather than just a display year
--     (two schemes could in principle share a year_start across
--     different programs). Kept in sync wherever scheme_year is set.
CREATE TABLE question_appearance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES question(id),
    question_paper_id UUID NOT NULL REFERENCES question_paper(id),
    question_number VARCHAR(20),
    question_text TEXT,
    content JSONB,                       -- structured { stem, context, instruction, sub_parts } for THIS appearance
    similarity_score NUMERIC(5,4),
    scheme_year SMALLINT,
    scheme_id UUID REFERENCES scheme(id),
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(question_id, question_paper_id)
);

CREATE INDEX idx_question_appearance_scheme_id ON question_appearance(scheme_id);

-- One-off backfill for rows inserted before scheme_id existed (it's
-- only auto-set going forward by process_question_paper() /
-- admin_fix_question_paper_scheme()). Safe to re-run — only touches
-- rows still missing it. Run this once on an existing database after
-- adding the scheme_id column, otherwise the student-facing Scheme
-- filter will show nothing for papers processed before this change.
-- UPDATE question_appearance qa
-- SET scheme_id = sa.scheme_id
-- FROM question_paper qp
-- JOIN subject_alias sa ON sa.id = qp.subject_alias_id
-- WHERE qa.question_paper_id = qp.id
--   AND qa.scheme_id IS NULL;

CREATE TABLE question_solution (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES question(id),
    solution_text TEXT,
    solution_type VARCHAR(20) CHECK (solution_type IN ('text','pdf','video','ai')),
    generated_by_ai BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ai_extraction_result: audit log of raw AI responses + cost
-- tracking per paper. Separate from ai_processing_log, which
-- stays as the lightweight status/summary log.
CREATE TABLE ai_extraction_result (
    id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_paper_id        UUID NOT NULL REFERENCES question_paper(id),
    provider                  VARCHAR(20),
    model_name                VARCHAR(100),
    raw_response               JSONB NOT NULL,
    extracted_question_count  INTEGER,
    processing_time_ms        INTEGER,
    input_tokens               INTEGER,
    output_tokens               INTEGER,
    estimated_cost             NUMERIC(10,4),
    created_at                  TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- 3. USERS, BILLING & PROGRESS
-- ============================================================

-- Moved up from the tail of the original script (was defined near
-- engineering colleges at the very end) so it exists BEFORE
-- app_user, which references it via college_id — CREATE TABLE
-- order matters for a straight-through, single-pass script.
CREATE TABLE engineering_colleges (
    id BIGSERIAL PRIMARY KEY,
    canonical_name VARCHAR(255) NOT NULL UNIQUE,
    short_name VARCHAR(50),
    city VARCHAR(100) NOT NULL,
    kea_code CHAR(4),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Index frequently scanned attributes for performance optimization
CREATE INDEX idx_colleges_city ON engineering_colleges(city);
CREATE INDEX idx_colleges_kea ON engineering_colleges(kea_code);

-- app_user: college_id is BIGINT (not UUID) since it points at
-- engineering_colleges, which is BIGSERIAL-keyed unlike the
-- UUID-keyed university/program/branch catalogs.
-- college_other_name stores a free-text college when the student
-- picks "Other" on My details (college_id is null in that case).
-- first_name/last_name/is_verified are collected via the "My details"
-- page (src/pages/DetailsPage.jsx) — is_verified always resets to
-- false whenever details are (re)saved. is_admin gates the
-- /admin/* panel (see 02_permissions.sql's is_admin_user() helper
-- and RLS policies).
CREATE TABLE app_user (
    id UUID PRIMARY KEY REFERENCES auth.users(id),
    university_id UUID REFERENCES university(id),
    program_id UUID REFERENCES program(id),
    branch_id UUID REFERENCES branch(id),
    college_id BIGINT REFERENCES engineering_colleges(id),
    college_other_name TEXT,
    full_name VARCHAR(150),
    first_name TEXT,
    last_name TEXT,
    phone VARCHAR(15),
    usn VARCHAR(20),
    current_sem SMALLINT,
    is_verified BOOLEAN NOT NULL DEFAULT false,
    is_admin BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Session/device limit enforcement (max registered devices per account
-- is admin-configurable via security_settings.max_registered_devices,
-- default 5 — only one device holds the active session at a time). A "device" is
-- identified by a client-computed fingerprint (browser/OS signals hashed
-- — see src/utils/deviceFingerprint.js), not a cookie/localStorage id,
-- specifically so clearing the browser's cache/site data doesn't let a
-- blocked 3rd device slip back in as if it were new.
--
-- register_device()/check_device_session() (02_permissions.sql) are the
-- only writers — device_fingerprint is never trusted from anywhere else.
-- At most one row per user can have is_active = true (enforced by the
-- partial unique index below); signing in on a different registered
-- device flips which row that is, and the client whose row just got
-- flipped off notices on its next periodic check_device_session() call
-- and signs itself out.
--
-- Admin accounts (app_user.is_admin) are exempt entirely — register_device()
-- returns "allowed" immediately for them without ever inserting a row
-- here, so admins can be signed in from any number of devices at once.
--
-- user_id references auth.users, NOT app_user, deliberately: app_user is
-- created lazily on first sign-in (ensureAppUserProfile, src/lib/auth.js)
-- in parallel with — not before — register_device() being called, so an
-- FK to app_user would race a brand-new user's very first login (the
-- INSERT here could fire before that row exists, fail on the FK, and get
-- misread client-side as "device limit reached"). auth.users always
-- exists the instant a session does, so there's nothing to race.
CREATE TABLE user_device (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    device_fingerprint VARCHAR(64) NOT NULL,
    device_label TEXT,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(user_id, device_fingerprint)
);

CREATE UNIQUE INDEX idx_user_device_one_active_per_user
    ON user_device(user_id) WHERE is_active;

-- Admin-facing "unusual activity" feed, populated by register_device()
-- when it blocks a 3rd device or kicks a device out in favor of a
-- newer sign-in. Not shown to end users — see admin_read_all_security_events.
-- user_id references auth.users for the same race-avoidance reason as
-- user_device above. Since that means PostgREST can't embed app_user
-- directly off this FK, getAdminSecurityEvents (admin.js) resolves
-- names via a separate batched app_user lookup instead.
CREATE TABLE security_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    event_type VARCHAR(30) NOT NULL CHECK (event_type IN ('blocked_third_device', 'device_signed_out')),
    device_label TEXT,
    other_device_label TEXT,
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_security_event_created ON security_event(created_at DESC);
CREATE INDEX idx_security_event_user ON security_event(user_id);

-- UNIQUE(subject_id) written inline directly (rather than a
-- separate conditional ALTER ... ADD CONSTRAINT) since this is a
-- fresh create — the admin panel upserts one row per subject
-- (`onConflict: subject_id`), which requires this unique key.
--
-- base_amount is a flat, admin-typed price for the WHOLE subject (set
-- from /admin/pricing — src/pages/admin/AdminPricingPage.jsx),
-- regardless of how many papers that subject has (e.g. DBMS having 8
-- papers doesn't multiply its price). There is no per-subject
-- discount here — discounts are computed at checkout time based on
-- how many *different subjects* a student buys together in one
-- purchase, see pricing_discount_tier below. validity_days is how
-- long a purchase of this subject grants access for once paid
-- (defaults to 180 days / ~6 months) — read by create-payment-order
-- and copied onto payment_order at checkout time.
CREATE TABLE subject_pricing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES subject(id),
    base_amount NUMERIC(8,2) NOT NULL,
    currency VARCHAR(5) DEFAULT 'INR',
    validity_days INTEGER NOT NULL DEFAULT 180 CHECK (validity_days > 0),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(subject_id)
);

-- Defaults applied to every NEW subject (trigger below). Admin "Default
-- pricing for all subjects" also writes here so future subjects match.
CREATE TABLE subject_pricing_defaults (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    base_amount NUMERIC(8, 2) NOT NULL DEFAULT 99 CHECK (base_amount >= 0),
    validity_days INTEGER NOT NULL DEFAULT 90 CHECK (validity_days > 0),
    currency VARCHAR(5) NOT NULL DEFAULT 'INR',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO subject_pricing_defaults (id, base_amount, validity_days, currency)
VALUES (1, 99, 90, 'INR');

-- Auto-price newly inserted subjects from subject_pricing_defaults.
CREATE OR REPLACE FUNCTION apply_default_subject_pricing()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_amount NUMERIC(8, 2);
  v_days INTEGER;
  v_currency VARCHAR(5);
BEGIN
  SELECT d.base_amount, d.validity_days, d.currency
  INTO v_amount, v_days, v_currency
  FROM subject_pricing_defaults d
  WHERE d.id = 1;

  IF v_amount IS NULL THEN
    v_amount := 99;
    v_days := 90;
    v_currency := 'INR';
  END IF;

  INSERT INTO subject_pricing (subject_id, base_amount, currency, validity_days, is_active)
  VALUES (NEW.id, v_amount, v_currency, v_days, true)
  ON CONFLICT (subject_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS subject_apply_default_pricing ON subject;
CREATE TRIGGER subject_apply_default_pricing
  AFTER INSERT ON subject
  FOR EACH ROW
  EXECUTE FUNCTION apply_default_subject_pricing();

-- Multi-subject checkout discount ladder: "buy at least `min_subjects`
-- DIFFERENT subjects together in one checkout" => `discount_percent`
-- off all of them (e.g. CN + WT together => 5% off both; CN + WT +
-- DBMS together => 10% off all three). The highest-matching tier
-- wins (see the app's tierPercentFor()). This is evaluated fresh by
-- create-payment-order for every order in a checkout batch — it is
-- NOT a property of any single subject, so subject_pricing carries no
-- discount field at all. Seeded with the tiers requested at launch —
-- all editable from the admin UI.
CREATE TABLE pricing_discount_tier (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    min_subjects INTEGER NOT NULL UNIQUE,
    discount_percent NUMERIC(5, 2) NOT NULL CHECK (discount_percent >= 0 AND discount_percent <= 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO pricing_discount_tier (min_subjects, discount_percent)
VALUES (2, 5), (3, 10), (5, 20)
ON CONFLICT (min_subjects) DO NOTHING;

-- One payment_order now covers the WHOLE cart a student checks out
-- with in one go (possibly several different subjects), not just one
-- subject — see payment_order_item below for the per-subject
-- breakdown. `subject_id`/`validity_days` are therefore nullable and
-- left NULL by new code (create-payment-order always writes the
-- breakdown to payment_order_item instead); they're kept only for any
-- legacy rows created back when an order always meant exactly one
-- subject. `amount_total`, `currency`, `discount_percent`, `status`,
-- `gateway_order_id`, `gateway_payment_id` remain ORDER-level fields —
-- they describe the whole combined purchase regardless of how many
-- subjects it contains. discount_percent records whatever multi-
-- subject discount this specific order actually got (based on the
-- size of the checkout batch it was part of) — amount_total already
-- has it baked in; this is kept alongside purely for auditing/receipts.
CREATE TABLE payment_order (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id),
    subject_id UUID REFERENCES subject(id),
    amount_total NUMERIC(8,2) NOT NULL,
    amount_paid NUMERIC(8,2) DEFAULT 0.00,
    currency VARCHAR(5) DEFAULT 'INR',
    validity_days INTEGER CHECK (validity_days > 0),
    discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0 AND discount_percent <= 100),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed', 'expired')),
    payment_gateway VARCHAR(50),
    gateway_order_id VARCHAR(100) UNIQUE,
    gateway_payment_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Per-subject breakdown of a (possibly multi-subject) payment_order —
-- one row per subject the student unlocked in that single checkout.
-- base_amount/validity_days are each subject's own snapshot from
-- subject_pricing at order-creation time (same "snapshot, don't
-- re-read at confirmation time" reasoning as payment_order's old
-- single-subject columns above) — base_amount is BEFORE the order's
-- discount_percent is applied, since the discount is a property of
-- the whole order, not any one line item.
CREATE TABLE payment_order_item (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_order_id UUID NOT NULL REFERENCES payment_order(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subject(id),
    base_amount NUMERIC(8,2) NOT NULL,
    validity_days INTEGER NOT NULL DEFAULT 180 CHECK (validity_days > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (payment_order_id, subject_id)
);

CREATE TABLE subscription (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id),
    subject_id UUID NOT NULL REFERENCES subject(id),
    order_id UUID REFERENCES payment_order(id),
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'refunded')),
    activated_at TIMESTAMP DEFAULT NOW(),
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, subject_id)
);

-- Syllabus-search credits (admin-editable settings + buyable packs).
-- free_included_credits: granted once per account (default 1).
-- credits_per_subject: added on each subject unlock (default 5).
-- Extra packs are purchased via search_credit_order / Razorpay.
CREATE TABLE search_credit_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    credits_per_subject INTEGER NOT NULL DEFAULT 5 CHECK (credits_per_subject >= 0),
    free_included_credits INTEGER NOT NULL DEFAULT 1 CHECK (free_included_credits >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO search_credit_settings (id, credits_per_subject, free_included_credits)
VALUES (1, 5, 1);

-- Free-preview caps + payments master switch (admin-editable).
-- Permissions: 02_permissions.sql section (d) + "Paywall / free-preview settings".
CREATE TABLE paywall_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    payments_enabled BOOLEAN NOT NULL DEFAULT true,
    free_question_limit INTEGER NOT NULL DEFAULT 10 CHECK (free_question_limit >= 0),
    free_topics_count INTEGER NOT NULL DEFAULT 3 CHECK (free_topics_count >= 0),
    free_keywords_count INTEGER NOT NULL DEFAULT 3 CHECK (free_keywords_count >= 0),
    free_questions_per_section INTEGER NOT NULL DEFAULT 5 CHECK (free_questions_per_section >= 0),
    free_papers_count INTEGER NOT NULL DEFAULT 3 CHECK (free_papers_count >= 0),
    donation_qr_path TEXT,
    donation_button_enabled BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.paywall_settings
    ADD COLUMN IF NOT EXISTS donation_qr_path TEXT,
    ADD COLUMN IF NOT EXISTS donation_button_enabled BOOLEAN NOT NULL DEFAULT true;

INSERT INTO paywall_settings (
    id,
    payments_enabled,
    free_question_limit,
    free_topics_count,
    free_keywords_count,
    free_questions_per_section,
    free_papers_count
)
VALUES (1, true, 10, 3, 3, 5, 3);

-- Login-security caps (admin-editable). Permissions: 02_permissions.sql.
CREATE TABLE security_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    max_registered_devices INTEGER NOT NULL DEFAULT 5 CHECK (max_registered_devices >= 1 AND max_registered_devices <= 20),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO security_settings (id, max_registered_devices)
VALUES (1, 5);

CREATE TABLE search_credit_pack (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    credits INTEGER NOT NULL CHECK (credits > 0),
    amount NUMERIC(8, 2) NOT NULL CHECK (amount >= 0),
    currency VARCHAR(5) NOT NULL DEFAULT 'INR',
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO search_credit_pack (credits, amount, sort_order)
VALUES (5, 29, 1), (10, 49, 2), (20, 79, 3);

CREATE TABLE user_search_credit (
    user_id UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
    included_granted INTEGER NOT NULL DEFAULT 0 CHECK (included_granted >= 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE search_credit_order (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id),
    pack_id UUID NOT NULL REFERENCES search_credit_pack(id),
    credits INTEGER NOT NULL CHECK (credits > 0),
    amount_total NUMERIC(8, 2) NOT NULL,
    amount_paid NUMERIC(8, 2) NOT NULL DEFAULT 0,
    currency VARCHAR(5) NOT NULL DEFAULT 'INR',
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
      CHECK (status IN ('pending', 'completed', 'failed', 'expired')),
    payment_gateway VARCHAR(50),
    gateway_order_id VARCHAR(100) UNIQUE,
    gateway_payment_id VARCHAR(100),
    -- True only after balance was incremented (prevents completed-but-uncredited orders).
    credits_applied BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Saved Predicted Questions reports — one row per search, visible for 30 days.
CREATE TABLE syllabus_search_report (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES subject(id),
    subject_name TEXT NOT NULL,
    syllabus_text TEXT NOT NULL,
    extracted_topics TEXT[] NOT NULL DEFAULT '{}',
    extracted_keywords TEXT[] NOT NULL DEFAULT '{}',
    question_count INTEGER NOT NULL DEFAULT 0,
    questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    ai_report JSONB,
    headline TEXT,
    model_used TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE question_paper_comparison_report (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    paper_hash TEXT NOT NULL CHECK (paper_hash ~ '^[a-f0-9]{64}$'),
    created_by UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    result JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_bookmark (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id),
    question_id UUID NOT NULL REFERENCES question(id),
    note TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, question_id)
);

CREATE TABLE user_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id),
    question_id UUID NOT NULL REFERENCES question(id),
    status VARCHAR(20) CHECK (status IN ('viewed', 'practiced', 'mastered')),
    last_accessed_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(user_id, question_id)
);

CREATE TABLE content_report (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES app_user(id),
    question_id UUID REFERENCES question(id),
    report_type VARCHAR(50) CHECK (report_type IN ('wrong_answer', 'typo', 'wrong_marks', 'other')),
    description TEXT,
    status VARCHAR(20) DEFAULT 'open' CHECK (status IN ('open', 'investigating', 'fixed', 'ignored')),
    created_at TIMESTAMP DEFAULT NOW()
);

-- One star rating (1–5) per student — enforced by PRIMARY KEY on user_id.
CREATE TABLE user_app_rating (
    user_id UUID PRIMARY KEY REFERENCES app_user(id) ON DELETE CASCADE,
    rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Repeatable suggestions, complaints, and general feedback from students.
CREATE TABLE user_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    category VARCHAR(20) NOT NULL CHECK (category IN ('suggestion', 'complaint', 'other')),
    message TEXT NOT NULL CHECK (char_length(trim(message)) >= 10),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_feedback_user_created ON user_feedback(user_id, created_at DESC);
CREATE INDEX idx_user_feedback_created ON user_feedback(created_at DESC);

-- Payment disputes, activation issues, refund requests, and related queries.
CREATE TABLE user_payment_query (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
    category VARCHAR(30) NOT NULL CHECK (category IN ('dispute', 'not_activated', 'wrong_amount', 'refund', 'other')),
    message TEXT NOT NULL CHECK (char_length(trim(message)) >= 10),
    order_reference TEXT,
    attachment_path TEXT,
    linked_payment_kind VARCHAR(20) CHECK (linked_payment_kind IS NULL OR linked_payment_kind IN ('subscription', 'credit')),
    linked_payment_id UUID,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_progress', 'resolved', 'dismissed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_payment_query_status ON user_payment_query(status);

CREATE INDEX idx_user_payment_query_user_created ON user_payment_query(user_id, created_at DESC);
CREATE INDEX idx_user_payment_query_created ON user_payment_query(created_at DESC);

-- paper_processing_issue: admin-visible log of PDF uploads that were
-- rejected before insert, skipped as duplicates, or failed during
-- question extraction. Populated by handle-paper-upload and
-- parse-question-paper (service role inserts; admins read via RLS).
--
-- outcome 'flagged': NON-blocking — unlike rejected/failed/skipped,
-- the paper is still created and processed normally (using a
-- best-guess fallback), but something needs a human look, e.g. the
-- printed subject code didn't match any known scheme-prefix rule.
-- resolved_at is set once an admin acts on it (see
-- admin_fix_question_paper_scheme() in 02_permissions.sql), so the
-- admin console can distinguish outstanding vs already-handled flags.
CREATE TABLE paper_processing_issue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- CASCADE (not SET NULL): when a question_paper row is deleted the
    -- linked issue rows must go too — SET NULL left orphaned extraction
    -- issues showing on the admin Paper Processing page as ghost rows
    -- with no paper to action. Upload-stage issues that never got a
    -- question_paper_id (duplicate_paper, upload_failed, …) are still
    -- cleaned up explicitly by storage_path in
    -- _admin_delete_question_paper_cascade().
    question_paper_id UUID REFERENCES question_paper(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    file_name VARCHAR(255),
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('upload', 'extraction')),
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('rejected', 'failed', 'skipped', 'flagged')),
    issue_code VARCHAR(50) NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    technical_detail TEXT,
    extracted_metadata JSONB,
    folder_subject_code VARCHAR(50),
    folder_subject_name TEXT,
    folder_canonical_name VARCHAR(100),
    year SMALLINT,
    session VARCHAR(10),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_paper_processing_issue_created ON paper_processing_issue(created_at DESC);
CREATE INDEX idx_paper_processing_issue_stage ON paper_processing_issue(stage);
CREATE INDEX idx_paper_processing_issue_outcome ON paper_processing_issue(outcome);
CREATE INDEX idx_paper_processing_issue_storage_path ON paper_processing_issue(storage_path);
CREATE INDEX idx_paper_processing_issue_paper_id ON paper_processing_issue(question_paper_id);

CREATE TABLE ai_processing_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_paper_id UUID REFERENCES question_paper(id),
    status VARCHAR(20) CHECK (status IN ('pending','processing','completed','failed')),
    error_message TEXT,
    processed_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================
-- 4. PERFORMANCE INDEXES
-- ============================================================

CREATE INDEX idx_program_university_id ON program(university_id);
CREATE INDEX idx_branch_program_id ON branch(program_id);
CREATE INDEX idx_scheme_university_program ON scheme(university_id, program_id);
CREATE INDEX idx_subject_hierarchy ON subject(university_id, program_id, branch_id);
CREATE INDEX idx_subject_alias_subject_id ON subject_alias(subject_id);
CREATE INDEX idx_topic_subject_id ON topic(subject_id);
CREATE INDEX idx_question_topic_id ON question(topic_id);
CREATE INDEX idx_question_paper_alias_id ON question_paper(subject_alias_id);
CREATE INDEX idx_extraction_paper ON ai_extraction_result(question_paper_id);
CREATE INDEX idx_subscription_user_id ON subscription(user_id);
CREATE INDEX search_credit_order_user_idx ON search_credit_order(user_id, created_at DESC);
CREATE INDEX payment_order_item_order_idx ON payment_order_item(payment_order_id);
CREATE INDEX payment_order_item_subject_idx ON payment_order_item(subject_id);
CREATE INDEX idx_pricing_active ON subject_pricing(subject_id) WHERE is_active = TRUE;
CREATE INDEX idx_progress_mastery ON user_progress(user_id, status);
CREATE INDEX idx_report_open ON content_report(status) WHERE status = 'open';
CREATE INDEX syllabus_search_report_user_active_idx
  ON syllabus_search_report (user_id, created_at DESC)
  WHERE is_active = true;
CREATE INDEX syllabus_search_report_expires_idx
  ON syllabus_search_report (expires_at)
  WHERE is_active = true;
CREATE INDEX question_paper_comparison_report_lookup_idx
  ON question_paper_comparison_report (paper_hash, created_at DESC, expires_at);

CREATE INDEX idx_question_keywords_gin ON question USING gin(keywords);
CREATE INDEX idx_question_hash ON question(topic_id, question_hash);
CREATE INDEX idx_question_search ON question USING gin(search_vector);

-- GIN index for querying INTO question.content (e.g. "find all
-- questions with more than 3 sub_parts", or filtering by structure).
-- Not needed if you'll only ever read the whole blob for display —
-- included here since it's cheap and this is a fresh create, not a
-- live-table migration where write overhead would matter more.
CREATE INDEX idx_question_content_gin ON question USING GIN (content);

-- ANN index for cosine-similarity duplicate search.
-- `lists` is a starting point for moderate row counts; revisit
-- (typically sqrt(row_count)) once you've ingested your full
-- corpus rather than just the validation batch.
CREATE INDEX idx_question_embedding ON question
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- Fingerprint tables/images inside question.content for dedup.
-- Tables: headers + row DATA only (label captions like "TABLE Q5(B)"
-- vs "Play Tennis Dataset" differ across papers but the grid is the
-- same question). Images: SHA-256 of cropped PNG bytes when the Edge
-- Function stored content.images[].hash — identical table scans crop
-- to the same hash even when question wording differs.
CREATE OR REPLACE FUNCTION question_media_fingerprint(p_content JSONB)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  WITH
  table_parts AS (
    SELECT 'table:' ||
      lower(regexp_replace(
        coalesce((
          SELECT string_agg(value, '|' ORDER BY ord)
          FROM jsonb_array_elements_text(tbl->'headers') WITH ORDINALITY AS h(value, ord)
        ), ''),
        '\s+', ' ', 'g'
      )) || ':' ||
      lower(regexp_replace(
        coalesce((
          SELECT string_agg(row_line, ';' ORDER BY row_line)
          FROM (
            SELECT (
              SELECT string_agg(lower(regexp_replace(cell, '\s+', ' ', 'g')), '|' ORDER BY cell_ord)
              FROM jsonb_array_elements_text(row_elem) WITH ORDINALITY AS c(cell, cell_ord)
            ) AS row_line
            FROM jsonb_array_elements(tbl->'rows') AS r(row_elem)
          ) rows_sub
          WHERE row_line IS NOT NULL AND row_line <> ''
        ), ''),
        '\s+', ' ', 'g'
      )) AS part
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_content->'tables') = 'array' THEN p_content->'tables' ELSE '[]'::jsonb END
    ) AS tbl
    WHERE p_content IS NOT NULL AND p_content <> 'null'::jsonb
  ),
  image_parts AS (
    SELECT CASE
      WHEN coalesce(nullif(trim(img->>'hash'), ''), '') <> '' THEN
        'img:' || lower(trim(img->>'hash'))
      ELSE
        'media:' ||
        lower(regexp_replace(coalesce(img->>'type', ''), '\s+', ' ', 'g')) || ':' ||
        lower(regexp_replace(coalesce(img->>'alt', ''), '\s+', ' ', 'g'))
    END AS part
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_content->'images') = 'array' THEN p_content->'images' ELSE '[]'::jsonb END
    ) AS img
    WHERE p_content IS NOT NULL AND p_content <> 'null'::jsonb
  ),
  visual_parts AS (
    SELECT 'media:' ||
      lower(regexp_replace(coalesce(vis->>'type', ''), '\s+', ' ', 'g')) || ':' ||
      lower(regexp_replace(coalesce(vis->>'description', ''), '\s+', ' ', 'g')) AS part
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(p_content->'visuals') = 'array' THEN p_content->'visuals' ELSE '[]'::jsonb END
    ) AS vis
    WHERE p_content IS NOT NULL AND p_content <> 'null'::jsonb
  ),
  all_parts AS (
    SELECT part FROM table_parts WHERE part IS NOT NULL AND part <> 'table::'
    UNION
    SELECT part FROM image_parts WHERE part IS NOT NULL AND part <> 'media::'
    UNION
    SELECT part FROM visual_parts WHERE part IS NOT NULL AND part <> 'media::'
  ),
  table_fp AS (
    SELECT coalesce(string_agg(part, E'\n' ORDER BY part), '') AS value FROM table_parts
    WHERE part IS NOT NULL AND part <> 'table::'
  ),
  image_hash_fp AS (
    SELECT coalesce(string_agg(part, E'\n' ORDER BY part), '') AS value FROM image_parts
    WHERE part LIKE 'img:%'
  ),
  fallback_fp AS (
    SELECT coalesce(string_agg(part, E'\n' ORDER BY part), '') AS value FROM all_parts
  )
  -- Prefer structured table grid when present (same dataset across papers
  -- even if one paper also stored a PNG crop). Fall back to image hash
  -- when Gemini only gave a table image, then legacy type/alt metadata.
  SELECT coalesce(
    nullif((SELECT value FROM table_fp), ''),
    nullif((SELECT value FROM image_hash_fp), ''),
    nullif((SELECT value FROM fallback_fp), ''),
    ''
  );
$$;

-- Lets the dedup RPC find candidate questions scoped to a subject
-- without joining through topic on every comparison row.
CREATE INDEX idx_question_appearance_paper ON question_appearance(question_paper_id);

-- Prevents the same physical PDF from ever creating a second
-- question_paper row FOR THE SAME SUBJECT, regardless of what
-- year/session/filename metadata was entered. Scoped to
-- subject_alias_id (not global) because cross-listed electives
-- shared between branches (e.g. VTU's "10CS/IS832") are separate
-- `subject`/`subject_alias` rows — the exact same physical PDF
-- legitimately needs its own question_paper row under each branch's
-- alias, so a global hash collision would wrongly skip extraction
-- for the second branch. Partial index (not a plain UNIQUE
-- constraint) since file_hash is NULL until the Edge Function
-- computes it — NULLs don't collide under uniqueness anyway, but
-- being explicit here avoids ambiguity for future readers.
CREATE UNIQUE INDEX idx_question_paper_file_hash
  ON question_paper (subject_alias_id, file_hash)
  WHERE file_hash IS NOT NULL;

-- Fast "does this hash already exist for this subject" lookup from
-- the Edge Function before attempting an insert/update, so it can
-- return a clean "already processed" response instead of a raw
-- constraint violation.
CREATE INDEX idx_question_paper_file_hash_lookup
  ON question_paper (subject_alias_id, file_hash);

-- ============================================================
-- 5. SEARCH VECTOR TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION update_question_search()
RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    to_tsvector('english',
      coalesce(NEW.question_text, '') || ' ' ||
      coalesce(NEW.concept, '')
    );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_question_search
  BEFORE INSERT OR UPDATE ON question
  FOR EACH ROW
  EXECUTE FUNCTION update_question_search();

-- ============================================================
-- 6. RPC: claim_question_paper_for_processing
-- ============================================================

CREATE OR REPLACE FUNCTION claim_question_paper_for_processing(
  p_paper_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_current_status VARCHAR(20);
BEGIN
  SELECT processing_status INTO v_current_status
  FROM question_paper
  WHERE id = p_paper_id
  FOR UPDATE;

  IF v_current_status IS NULL THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', 'Question paper not found'
    );
  END IF;

  IF v_current_status IN ('pending', 'failed') THEN
    UPDATE question_paper
    SET processing_status = 'processing',
        processing_error = NULL,
        updated_at = NOW()
    WHERE id = p_paper_id;

    INSERT INTO ai_processing_log (question_paper_id, status, error_message)
    VALUES (p_paper_id, 'processing', 'Paper claimed successfully by execution script.');

    RETURN jsonb_build_object(
      'success', TRUE,
      'previous_status', v_current_status
    );
  ELSE
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', format('Paper cannot be claimed. Current status is: %s', v_current_status)
    );
  END IF;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', FALSE,
    'error', SQLERRM
  );
END;
$$;

-- ============================================================
-- RPC: process_question_paper
--
-- Purpose: Accepts the FULL parsed result from Gemini/Claude for
-- one question paper (as JSON) and inserts/links everything in
-- ONE database transaction:
--   - new topics (if any)
--   - new questions (if not a semantic duplicate)
--   - question_appearance rows (always — now carrying the exact
--     as-extracted text + structured content + similarity score
--     for this paper)
--   - question_solution rows (if solutions provided, new questions only)
--   - question_paper status update
--   - ai_processing_log entry
--
-- If ANY step fails (bad data, constraint violation, etc.),
-- Postgres automatically rolls back the ENTIRE transaction —
-- no partial data is ever left in the tables.
--
-- ── DUPLICATE DETECTION ──────────────────────────────────────
-- Uses cosine similarity over an `embedding` vector (768-dim,
-- gemini-embedding-001) supplied per question by the Edge
-- Function, rather than a text-prefix match — this catches
-- questions that mean the same thing but are worded differently
-- across papers/years.
--
-- The Edge Function builds each embedding from the FULL flattened
-- question text (stem, context, instruction, sub_parts), structured
-- tables, and image/visual descriptors — not stem-only — so shared
-- setup text and differing figures/tables affect matching.
--
-- After a semantic match, a media fingerprint (tables + image hash/
-- alt/type + visual type/description) must also agree when BOTH the
-- candidate and incoming question carry media metadata. This stops
-- two questions with similar wording but different diagrams/tables
-- from being auto-linked.
--
-- When embedding similarity MISSES (wording drift across years) but
-- the table grid or cropped image hash is identical, a secondary
-- exact media-fingerprint match within the same subject still links
-- the question so occurrence_count stays accurate for dataset/table
-- questions (common in ML papers — same Play-Tennis / weather table,
-- different question phrasing).
--
-- Matching is scoped to the SAME SUBJECT (via topic_id → topic.
-- subject_id), not the same topic, since the AI's topic_name
-- assignment for a duplicate may drift slightly between papers
-- even when the underlying question is identical.
--
-- Duplicates are auto-linked with NO human review step:
--   - similarity >= v_similarity_threshold (0.93) → treated as the
--     same question. No new `question` row. `occurrence_count` on
--     the canonical question is incremented. A question_appearance
--     row is still inserted, carrying THIS paper's exact wording
--     (flattened + structured) and the similarity score — so
--     duplicate wordings remain visible even though they share one
--     canonical question_id.
--   - similarity < threshold, or no embedding supplied → treated
--     as a new question UNLESS an exact media fingerprint match
--     exists in this subject (table data or image hash), in which
--     case it links to that canonical question with similarity NULL.
--
-- The 0.93 threshold is a starting point, not a measured value.
-- Audit real auto-linked pairs via similarity_score on
-- question_appearance before trusting occurrence_count for
-- anything product-facing (e.g. frequency-based predictions).
--
-- ── STRUCTURED `content` JSONB ───────────────────────────────
-- The Edge Function sends a structured `content` field per
-- question — { stem, context, instruction, sub_parts } — instead
-- of (or alongside) the flat `question_text` blob. This is what
-- lets the UI render compound questions (shared schema/setup +
-- several distinct numbered asks) consistently without per-
-- question-shape branching. `question_text` stays populated as a
-- flattened plain-text fallback for FTS/display.
--
-- content is written to BOTH tables, with the SAME asymmetry
-- question_text already has:
--   - question.content       — set ONLY when inserting a NEW
--                               question (the canonical, first-
--                               seen structured wording). NOT
--                               overwritten when a paper links to
--                               an existing question as a
--                               duplicate — same as question_text.
--   - question_appearance.content — set on EVERY appearance (this
--                               paper's own exact structured
--                               wording), same as question_text.
-- ============================================================

CREATE OR REPLACE FUNCTION process_question_paper(
  p_paper_id   UUID,
  p_university_id UUID,
  p_subject_id    UUID,
  p_questions  JSONB   -- array of question objects, see shape below
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
/*
  p_questions expected shape — a JSONB array like:
  [
    {
      "question_text": "...",       -- flattened plain text (FTS/fallback)
      "content": {                  -- structured wording for UI
        "stem": null,
        "context": "emp (fname, Lname, SSN, ...)\n...",
        "instruction": "Give the relation algebra expression for the following:",
        "sub_parts": [
          { "label": "i", "text": "...", "marks": null }
        ]
      },
      "marks": 8,
      "question_type": "theory",
      "concept": "...",
      "keywords": ["a","b"],
      "difficulty": "Medium",
      "question_number": "1a",
      "topic_name": "HTML Fundamentals & CSS",
      "topic_unit_number": 1,
      "topic_id": null,           -- pass existing UUID if known, else null
      "solution_text": "...",     -- optional, omit/null to skip
      "embedding": [0.012, -0.04, ...]   -- 768 floats, or null/omitted to skip dedup for this row
    },
    ...
  ]
*/
DECLARE
  v_question          JSONB;
  v_content              JSONB;
  v_topic_id           UUID;
  v_topic_name         TEXT;
  v_topic_cache        JSONB := '{}'::JSONB; -- normalized name → id, this run
  v_question_id        UUID;
  v_embedding           VECTOR(768);
  v_match_question_id   UUID;
  v_match_similarity     NUMERIC;
  v_existing_media_fp    TEXT;
  v_incoming_media_fp    TEXT;
  v_inserted            INT := 0;
  v_linked               INT := 0;
  v_new_topics           INT := 0;
  v_solutions             INT := 0;
  v_scheme_year          SMALLINT;
  v_scheme_id            UUID;
  v_prior_question_ids   UUID[];
  v_similarity_threshold CONSTANT NUMERIC := 0.93; -- tune after auditing real auto-linked pairs
BEGIN

  -- Mark paper as processing — visible immediately even though
  -- we're still inside the same transaction as everything below.
  -- Clear any stale processing_error from a prior failed attempt.
  UPDATE question_paper
  SET processing_status = 'processing',
      processing_error = NULL,
      updated_at = NOW()
  WHERE id = p_paper_id;

  -- ── Reprocessing support (admin "Retry extraction") ─────────
  -- A re-run REPLACES this paper's previous extraction instead of
  -- stacking on top of it: drop the paper's own prior
  -- question_appearance rows, then recompute occurrence_count /
  -- is_active for the questions that lost them (same bookkeeping as
  -- _admin_delete_question_paper_cascade). Without this, every retry
  -- re-incremented occurrence_count for each re-linked question
  -- (double counting), and the ON CONFLICT guard below hid rather
  -- than fixed it. First-time processing is unaffected (no rows).
  SELECT ARRAY_AGG(DISTINCT question_id) INTO v_prior_question_ids
  FROM question_appearance
  WHERE question_paper_id = p_paper_id;

  IF v_prior_question_ids IS NOT NULL THEN
    DELETE FROM question_appearance WHERE question_paper_id = p_paper_id;

    UPDATE question q
    SET occurrence_count = sub.remaining,
        is_active = (sub.remaining > 0)
    FROM (
      SELECT qid AS question_id,
             (SELECT COUNT(*) FROM question_appearance qa WHERE qa.question_id = qid) AS remaining
      FROM UNNEST(v_prior_question_ids) AS qid
    ) sub
    WHERE q.id = sub.question_id;
  END IF;

  -- Resolved once per paper (constant across every question in it) —
  -- denormalized onto every question_appearance row below so
  -- "previous appearances" UI can show the scheme without a 3-way
  -- join. See question_appearance.scheme_year comment above.
  SELECT s.year_start, s.id INTO v_scheme_year, v_scheme_id
  FROM question_paper qp
  JOIN subject_alias sa ON sa.id = qp.subject_alias_id
  JOIN scheme s ON s.id = sa.scheme_id
  WHERE qp.id = p_paper_id;

  -- ── Loop through every question in the payload ─────────────
  FOR v_question IN SELECT * FROM jsonb_array_elements(p_questions)
  LOOP
    v_topic_id := NULLIF(v_question->>'topic_id', '')::UUID;

    -- Structured content payload, if supplied. NULL-safe: if the
    -- caller omits "content" entirely, this is JSONB 'null', which
    -- is fine to store as-is.
    v_content := v_question->'content';

    -- ── Resolve or create topic (idempotent) ──────────────────
    -- Unique constraint is topic_subject_id_name_key on
    -- (subject_id, name) — exact match after TRIM. Lookup must
    -- use the same normalization; ON CONFLICT handles races
    -- (concurrent papers inserting the same new topic) and
    -- repeat names within one payload. Prefer an in-run cache so
    -- we never re-insert a topic we already created this call.
    IF v_topic_id IS NULL THEN
      v_topic_name := NULLIF(TRIM(v_question->>'topic_name'), '');

      IF v_topic_name IS NOT NULL THEN
        IF v_topic_cache ? v_topic_name THEN
          v_topic_id := (v_topic_cache->>v_topic_name)::UUID;
        ELSE
          -- Prefer existing row: exact name first (matches UNIQUE),
          -- then case-insensitive so we reuse "HTML" when Gemini
          -- sends "html" instead of inserting a near-duplicate.
          -- Use LOWER(...) = LOWER(...) rather than ILIKE so
          -- characters like _ and % in topic names are literal.
          SELECT id INTO v_topic_id
          FROM topic
          WHERE subject_id = p_subject_id
            AND name = v_topic_name
          LIMIT 1;

          IF v_topic_id IS NULL THEN
            SELECT id INTO v_topic_id
            FROM topic
            WHERE subject_id = p_subject_id
              AND LOWER(name) = LOWER(v_topic_name)
            LIMIT 1;
          END IF;

          IF v_topic_id IS NULL THEN
            INSERT INTO topic (subject_id, name, unit_number, is_active)
            VALUES (
              p_subject_id,
              v_topic_name,
              NULLIF(v_question->>'topic_unit_number', '')::SMALLINT,
              TRUE
            )
            ON CONFLICT (subject_id, name) DO NOTHING
            RETURNING id INTO v_topic_id;

            IF v_topic_id IS NOT NULL THEN
              v_new_topics := v_new_topics + 1;
            ELSE
              -- Lost a race (or exact name already existed): re-select.
              SELECT id INTO v_topic_id
              FROM topic
              WHERE subject_id = p_subject_id
                AND name = v_topic_name
              LIMIT 1;
            END IF;
          END IF;

          IF v_topic_id IS NOT NULL THEN
            v_topic_cache := v_topic_cache || jsonb_build_object(v_topic_name, v_topic_id);
          END IF;
        END IF;
      END IF;
    END IF;

    -- ── Parse embedding (if supplied) from JSON array → vector ─
    v_embedding := NULL;
    IF v_question ? 'embedding'
       AND jsonb_typeof(v_question->'embedding') = 'array'
       AND jsonb_array_length(v_question->'embedding') > 0 THEN
      SELECT ('[' || string_agg(elem::text, ',') || ']')::VECTOR(768)
        INTO v_embedding
        FROM jsonb_array_elements_text(v_question->'embedding') AS elem;
    END IF;

    -- ── Semantic duplicate search, scoped to this SUBJECT ──────
    -- (joins through topic since `question` has no subject_id
    -- column directly — only topic_id)
    v_match_question_id := NULL;
    v_match_similarity := NULL;
    v_incoming_media_fp := question_media_fingerprint(v_content);

    IF v_embedding IS NOT NULL THEN
      SELECT q.id, 1 - (q.embedding <=> v_embedding)
        INTO v_match_question_id, v_match_similarity
        FROM question q
        JOIN topic t ON t.id = q.topic_id
        WHERE t.subject_id = p_subject_id
          AND q.embedding IS NOT NULL
        ORDER BY q.embedding <=> v_embedding
        LIMIT 1;

      IF v_match_similarity IS NULL OR v_match_similarity < v_similarity_threshold THEN
        v_match_question_id := NULL;
        v_match_similarity := NULL;
      END IF;
    END IF;

    -- When both sides carry tables/images/visuals, require the same
    -- media fingerprint — otherwise treat as a new question even if
    -- the embedding is similar (e.g. shared stem, different diagram).
    IF v_match_question_id IS NOT NULL THEN
      SELECT question_media_fingerprint(content)
        INTO v_existing_media_fp
        FROM question
        WHERE id = v_match_question_id;

      IF v_existing_media_fp <> ''
         AND v_incoming_media_fp <> ''
         AND v_existing_media_fp <> v_incoming_media_fp THEN
        v_match_question_id := NULL;
        v_match_similarity := NULL;
      END IF;
    END IF;

    -- Secondary match: identical table grid or cropped-image hash even
    -- when wording embeddings differ ("Apply CE algorithm…" vs
    -- "Write candidate elimination…" on the same weather dataset).
    IF v_match_question_id IS NULL AND v_incoming_media_fp <> '' THEN
      SELECT q.id
        INTO v_match_question_id
        FROM question q
        JOIN topic t ON t.id = q.topic_id
        WHERE t.subject_id = p_subject_id
          AND question_media_fingerprint(q.content) = v_incoming_media_fp
        ORDER BY q.created_at ASC
        LIMIT 1;
    END IF;

    IF v_match_question_id IS NOT NULL THEN
      -- ── DUPLICATE: link to existing canonical question ───────
      -- NOTE: question.content is deliberately NOT updated here,
      -- same as question.question_text isn't — the canonical row
      -- keeps whatever structured wording it was first inserted
      -- with. This paper's own wording still gets recorded below
      -- via question_appearance.content.
      v_question_id := v_match_question_id;

      -- is_active = TRUE matters for re-links against a question that
      -- was soft-deactivated earlier (its only paper was deleted, or a
      -- reprocess just cleared this paper's own prior rows above): it
      -- has an appearance again, so it must be visible again — the
      -- increment alone used to leave such questions permanently
      -- hidden from students.
      UPDATE question
        SET occurrence_count = occurrence_count + 1,
            is_active = TRUE
        WHERE id = v_question_id;

      v_linked := v_linked + 1;

    ELSE
      -- ── NEW QUESTION → insert ─────────────────────────────────
      INSERT INTO question (
        university_id, topic_id, question_text, content,
        marks, question_type, concept, keywords,
        difficulty, ai_generated, is_active,
        embedding, occurrence_count
      ) VALUES (
        p_university_id,
        v_topic_id,
        TRIM(v_question->>'question_text'),
        v_content,
        NULLIF(v_question->>'marks', '')::SMALLINT,
        NULLIF(v_question->>'question_type', ''),
        NULLIF(v_question->>'concept', ''),
        CASE
          WHEN v_question ? 'keywords'
          THEN ARRAY(SELECT jsonb_array_elements_text(v_question->'keywords'))
          ELSE NULL
        END,
        NULLIF(v_question->>'difficulty', ''),
        FALSE,
        TRUE,
        v_embedding,
        1
      )
      RETURNING id INTO v_question_id;

      v_inserted := v_inserted + 1;

      -- ── Optional solution, only for newly inserted questions ──
      IF v_question ? 'solution_text'
         AND NULLIF(v_question->>'solution_text', '') IS NOT NULL THEN
        INSERT INTO question_solution (
          question_id, solution_text, solution_type, generated_by_ai
        ) VALUES (
          v_question_id,
          v_question->>'solution_text',
          'ai',
          TRUE
        );
        v_solutions := v_solutions + 1;
      END IF;
    END IF;

    -- ── Always link this question to the paper, carrying THIS
    -- paper's exact wording (both flattened and structured) +
    -- similarity score (NULL if it's the original/first
    -- occurrence of the question) ────────────────────────────────
    INSERT INTO question_appearance (
      question_id, question_paper_id, question_number,
      question_text, content, similarity_score, scheme_year, scheme_id
    ) VALUES (
      v_question_id,
      p_paper_id,
      NULLIF(v_question->>'question_number', ''),
      TRIM(v_question->>'question_text'),
      v_content,
      v_match_similarity,
      v_scheme_year,
      v_scheme_id
    )
    ON CONFLICT (question_id, question_paper_id) DO NOTHING;

  END LOOP;

  -- ── Mark paper completed ────────────────────────────────────
  -- Clear processing_error so a successful retry does not leave
  -- a stale error from a prior failed attempt.
  --
  -- total_questions is recomputed from the ACTUAL question_appearance
  -- row count for this paper, not jsonb_array_length(p_questions) —
  -- the latter is just the size of THIS call's payload, which drifts
  -- from reality after a retry/reprocess (e.g. a partial first run
  -- followed by a fuller retry), leaving the paper-list "N questions"
  -- badge stuck showing a stale, too-low count. Counting the real
  -- rows here makes this self-healing on every completed run.
  UPDATE question_paper
  SET processing_status = 'completed',
      processing_error  = NULL,
      total_questions   = (
        SELECT COUNT(*) FROM question_appearance WHERE question_paper_id = p_paper_id
      ),
      updated_at        = NOW()
  WHERE id = p_paper_id;

  INSERT INTO ai_processing_log (question_paper_id, status, error_message)
  VALUES (
    p_paper_id,
    'completed',
    format('inserted:%s linked:%s new_topics:%s solutions:%s',
           v_inserted, v_linked, v_new_topics, v_solutions)
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'paper_id', p_paper_id,
    'new_questions', v_inserted,
    'linked_existing', v_linked,
    'new_topics', v_new_topics,
    'ai_solutions', v_solutions
  );

EXCEPTION WHEN OTHERS THEN
  -- ── ANYTHING above failing lands here ───────────────────────
  -- Postgres functions do NOT get their own separate transaction
  -- by default — this whole function runs inside whatever
  -- transaction the CALLER (the Edge Function's single RPC call)
  -- opened. That means when we hit this EXCEPTION block, all
  -- inserts/updates done above ARE rolled back — correct, that's
  -- the all-or-nothing behavior we want.
  --
  -- Any UPDATE/INSERT run HERE would also be rolled back once we
  -- RAISE again — so a 'failed' log row can never persist from
  -- inside this function. To make the failure status durable, the
  -- EDGE FUNCTION must write it after the RPC call throws, using
  -- a separate statement/transaction — see the Edge Function code.
  --
  -- This block simply re-raises with full context so the Edge
  -- Function gets a clear, specific error to log and act on.
  RAISE EXCEPTION 'process_question_paper failed for paper_id=%: %', p_paper_id, SQLERRM;
END;
$$;

-- ============================================================
-- 7. Convenience view: a canonical question alongside every
-- appearance's as-extracted text, for display in the UI
-- (e.g. "this question has appeared 3 times — here's how it
-- was worded each time").
--
-- Surfaces `content` (structured wording) at both the canonical
-- level and per-appearance, so the UI can render straight from
-- this view instead of needing a second query for structured
-- content.
-- ============================================================
CREATE OR REPLACE VIEW question_with_appearances AS
SELECT
  q.id AS question_id,
  q.question_text AS canonical_text,
  q.content AS canonical_content,
  q.occurrence_count,
  q.topic_id,
  COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'paper_id', qa.question_paper_id,
        'question_number', qa.question_number,
        'text', qa.question_text,
        'content', qa.content,
        'similarity_score', qa.similarity_score
      )
      ORDER BY qa.created_at
    ) FILTER (WHERE qa.id IS NOT NULL),
    '[]'::jsonb
  ) AS appearances
FROM question q
LEFT JOIN question_appearance qa ON qa.question_id = q.id
GROUP BY q.id, q.question_text, q.content, q.occurrence_count, q.topic_id;

-- ============================================================
-- 8. AI-generated model question papers (cache table + storage bucket)
--
-- Backs the "AI-generated model papers" section on the Predicted
-- Questions page: a Supabase Edge Function (supabase/functions/
-- generate-model-papers) ranks Top Questions with optional Gemini
-- curation for semantic diversity, and caches the list in
-- questions_json — so the (paid) Gemini call only ever runs once per
-- subject; every student after the first is served the cached list
-- straight from this table.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.model_question_paper (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  paper_number SMALLINT NOT NULL CHECK (paper_number BETWEEN 1 AND 3),
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL DEFAULT '',
  pdf_url TEXT NOT NULL DEFAULT '',
  questions_json JSONB NOT NULL DEFAULT '{"version":1,"questions":[]}'::jsonb,
  status TEXT NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
  source_question_count INTEGER NOT NULL DEFAULT 0,
  model_used TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subject_id, paper_number)
);

CREATE INDEX IF NOT EXISTS model_question_paper_subject_id_idx
  ON public.model_question_paper (subject_id);

-- ============================================================
-- 9. AI-enhanced prediction retrospective reports (cache table)
--
-- Backs the Prediction Analysis page: the
-- prediction-retrospective-report Edge Function runs Gemini once
-- per subject + scheme filter + latest paper, then caches the
-- AI-adjusted preparedness report here for every student.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.prediction_retrospective_report (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id UUID NOT NULL REFERENCES public.subject(id) ON DELETE CASCADE,
  scheme_key TEXT NOT NULL DEFAULT '',
  latest_paper_id UUID NOT NULL REFERENCES public.question_paper(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
  stats_analysis JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_report JSONB,
  model_used TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subject_id, scheme_key, latest_paper_id)
);

CREATE INDEX IF NOT EXISTS prediction_retrospective_report_subject_id_idx
  ON public.prediction_retrospective_report (subject_id);

-- Public bucket for uploaded/scanned past-paper PDFs.
-- Path layout: {university}/{program}/{branch}/{subject_code}/{filename}.pdf
-- Requires storage.objects SELECT policy in 02_permissions.sql (question_papers_public_read).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-papers',
  'question-papers',
  true,
  52428800,
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- Public bucket: these are our own AI-generated PDFs (not copyrighted
-- scans), so a public bucket lets `getPublicUrl()` serve them directly
-- without needing a `storage.objects` SELECT policy. Uploads only ever
-- happen from the Edge Function using the service-role key, which
-- bypasses RLS entirely, so no INSERT/UPDATE policy is needed either.
-- Path layout: {university short_name}/{program code}/{branch code}/
-- {subject canonical_name}/model-paper-1.pdf
INSERT INTO storage.buckets (id, name, public)
VALUES ('model-papers', 'model-papers', true)
ON CONFLICT (id) DO NOTHING;

-- Private bucket for payment-help receipts/screenshots (max 3 MB enforced in app).
-- Create via Dashboard → Storage if this INSERT fails (name: payment-query-attachments, private).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'payment-query-attachments',
  'payment-query-attachments',
  false,
  3145728,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- Public bucket for cropped question figures extracted during parse-question-paper.
-- Uploads only happen from the Edge Function using the service-role key.
-- Path layout: {question_paper_id}/{question_number}.png
-- Requires storage.objects SELECT policy in 02_permissions.sql (see question_images_public_read).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-images',
  'question-images',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- Public donation QR images; only admins may manage stored objects.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'donation-qr',
  'donation-qr',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- ============================================================
-- 10. Student VTU results (USN lookup + peer ranks)
--
-- Students add semester marksheets (manual entry for now). Others can
-- look up a USN to see the cached card. Class rank / percentile are
-- computed against other profiles on Smart Score with the same
-- college + branch for that semester — not VTU's official ranks.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.student_result_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usn TEXT NOT NULL,
  usn_normalized TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  college_code TEXT,
  college_name TEXT,
  branch_code TEXT,
  branch_name TEXT,
  scheme_label TEXT,
  cgpa NUMERIC(4, 2),
  backlog_count INT NOT NULL DEFAULT 0,
  user_id UUID REFERENCES public.app_user(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_result_profile_user_id_idx
  ON public.student_result_profile (user_id);

CREATE INDEX IF NOT EXISTS student_result_profile_college_branch_idx
  ON public.student_result_profile (college_code, branch_code);

CREATE TABLE IF NOT EXISTS public.student_result_semester (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL REFERENCES public.student_result_profile(id) ON DELETE CASCADE,
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 8),
  sgpa NUMERIC(4, 2),
  exam_session TEXT,
  total_credits NUMERIC(6, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, semester)
);

CREATE INDEX IF NOT EXISTS student_result_semester_profile_id_idx
  ON public.student_result_semester (profile_id);

CREATE TABLE IF NOT EXISTS public.student_result_subject (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  semester_id UUID NOT NULL REFERENCES public.student_result_semester(id) ON DELETE CASCADE,
  subject_code TEXT NOT NULL,
  subject_name TEXT NOT NULL,
  credits NUMERIC(4, 2) NOT NULL DEFAULT 0 CHECK (credits >= 0),
  grade TEXT NOT NULL,
  grade_points NUMERIC(4, 2) NOT NULL DEFAULT 0,
  sort_order SMALLINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_result_subject_semester_id_idx
  ON public.student_result_subject (semester_id);

-- Live additive: usn on app_user for existing databases
ALTER TABLE public.app_user ADD COLUMN IF NOT EXISTS usn VARCHAR(20);
