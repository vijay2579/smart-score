-- Publish-on-approve: an approved student contribution can be handed to the
-- normal paper pipeline (handle-paper-upload). These columns record whether
-- that happened, which question_paper was produced, and any pipeline note.

alter table public.student_paper_contribution
  add column if not exists published_paper_id uuid references public.question_paper(id) on delete set null,
  add column if not exists published_at timestamptz,
  add column if not exists publish_detail text;

create index if not exists student_paper_contribution_unpublished_idx
  on public.student_paper_contribution (reviewed_at)
  where status = 'accepted' and published_paper_id is null;
