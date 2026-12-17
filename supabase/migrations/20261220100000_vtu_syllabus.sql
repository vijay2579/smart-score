create table if not exists public.vtu_syllabus (
  id uuid primary key default gen_random_uuid(),
  scheme smallint not null,
  code text not null,
  title text not null,
  semester smallint,
  branches text[] not null default '{}',
  content text not null,
  source_pdf text,
  created_at timestamptz not null default now(),
  unique (scheme, code)
);
create index if not exists vtu_syllabus_scheme_sem_idx on public.vtu_syllabus (scheme, semester);
create index if not exists vtu_syllabus_branches_idx on public.vtu_syllabus using gin (branches);
alter table public.vtu_syllabus enable row level security;
drop policy if exists "vtu_syllabus read for signed-in" on public.vtu_syllabus;
create policy "vtu_syllabus read for signed-in" on public.vtu_syllabus for select to authenticated using (true);
grant select on public.vtu_syllabus to authenticated;
