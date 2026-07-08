-- Incremental migration: paper upload issue tracking for admin console.
-- Run this on an existing database that already has 01_schema + 02_permissions
-- applied, without rerunning the full reset.

CREATE TABLE IF NOT EXISTS paper_processing_issue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_paper_id UUID REFERENCES question_paper(id) ON DELETE SET NULL,
    storage_path TEXT NOT NULL,
    file_name VARCHAR(255),
    stage VARCHAR(20) NOT NULL CHECK (stage IN ('upload', 'extraction')),
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('rejected', 'failed', 'skipped')),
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paper_processing_issue_created ON paper_processing_issue(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_paper_processing_issue_stage ON paper_processing_issue(stage);
CREATE INDEX IF NOT EXISTS idx_paper_processing_issue_outcome ON paper_processing_issue(outcome);
CREATE INDEX IF NOT EXISTS idx_paper_processing_issue_storage_path ON paper_processing_issue(storage_path);
CREATE INDEX IF NOT EXISTS idx_paper_processing_issue_paper_id ON paper_processing_issue(question_paper_id);

GRANT SELECT ON public.paper_processing_issue TO authenticated;

ALTER TABLE public.paper_processing_issue ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "admin_read_all_paper_processing_issues" ON public.paper_processing_issue;
CREATE POLICY "admin_read_all_paper_processing_issues" ON public.paper_processing_issue
  FOR SELECT USING (public.is_admin_user());
