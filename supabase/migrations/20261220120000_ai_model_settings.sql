-- Admin-configurable AI model settings, one row per feature.
-- Edge functions read this with the service role; admins read/write it
-- through RLS so the Admin > AI models page can show and save values.
create table if not exists public.ai_model_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

comment on table public.ai_model_settings is
  'Per-feature Gemini model choices and fallback rules (question extraction, header read, reports). Missing keys fall back to code defaults.';

alter table public.ai_model_settings enable row level security;

drop policy if exists "ai_model_settings admin read" on public.ai_model_settings;
create policy "ai_model_settings admin read" on public.ai_model_settings
  for select to authenticated
  using (public.is_admin_user());

drop policy if exists "ai_model_settings admin insert" on public.ai_model_settings;
create policy "ai_model_settings admin insert" on public.ai_model_settings
  for insert to authenticated
  with check (public.is_admin_user());

drop policy if exists "ai_model_settings admin update" on public.ai_model_settings;
create policy "ai_model_settings admin update" on public.ai_model_settings
  for update to authenticated
  using (public.is_admin_user())
  with check (public.is_admin_user());
