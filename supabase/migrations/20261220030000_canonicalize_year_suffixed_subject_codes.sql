-- Canonicalize subject rows whose code carries a trailing "year-ish" suffix
-- (folder names like "BCHES102-2022" became "BCHES102202", "BPHYC102202",
-- "1BAIA103203" ...). Root cause: handle-paper-upload bootstrapped a subject
-- from the raw folder code instead of the catalog code. The function now
-- canonicalizes such codes (trimmedCodeCandidates) before any lookup or
-- auto-create; this migration repairs the rows it already created by moving
-- their topics, aliases and branch links onto the plain catalog subject.
--
-- Idempotent: it only touches rows that still exist in the suffixed form.

create temporary table _pairs on commit drop as
  select s.id as src, x.id as dst,
         substring(s.canonical_name from '([1-9]?B[A-Z]{2,6}[0-9]{3})[0-9]{3}$') as base_code
  from public.subject s
  join public.subject x on x.branch_id = s.branch_id
    and x.canonical_name = regexp_replace(s.canonical_name, '-([1-9]?B[A-Z]{2,6}[0-9]{3})[0-9]{3}$', '-\1')
    and x.id <> s.id
  where s.canonical_name ~ '-[1-9]?B[A-Z]{2,6}[0-9]{3}[0-9]{3}$';

update public.topic t set subject_id = p.dst from _pairs p where t.subject_id = p.src;

with moved as (
  update public.subject_alias a set subject_id = p.dst, updated_at = now()
  from _pairs p where a.subject_id = p.src
  returning a.scheme_id, a.semester, a.full_name, p.dst, p.base_code
)
insert into public.subject_alias (subject_id, scheme_id, code, semester, full_name)
select distinct on (m.scheme_id) m.dst, m.scheme_id, m.base_code, m.semester, m.full_name
from moved m
where not exists (select 1 from public.subject_alias b where b.scheme_id = m.scheme_id and b.code = m.base_code)
on conflict do nothing;

delete from public.subject_pricing sp using _pairs p where sp.subject_id = p.src;
delete from public.subject_branch sb using _pairs p where sb.subject_id = p.src;
delete from public.subject s using _pairs p where s.id = p.src;

-- Empty seeded duplicates: "BE-...-SEM2-<suffixed code>" (0 aliases, 0 papers)
-- next to their SEM1 counterpart.
with dupes as (
  select s.id from public.subject s
  where s.canonical_name ~ '-SEM2-[1-9]?B[A-Z]{2,6}[0-9]{3}[0-9]{3}$'
    and not exists (select 1 from public.subject_alias a where a.subject_id = s.id)
    and exists (
      select 1 from public.subject x
      where x.branch_id = s.branch_id
        and x.canonical_name = regexp_replace(s.canonical_name, 'SEM2', 'SEM1')
        and x.id <> s.id
    )
)
delete from public.subject_pricing sp using dupes d where sp.subject_id = d.id;
with dupes as (
  select s.id from public.subject s
  where s.canonical_name ~ '-SEM2-[1-9]?B[A-Z]{2,6}[0-9]{3}[0-9]{3}$'
    and not exists (select 1 from public.subject_alias a where a.subject_id = s.id)
    and exists (
      select 1 from public.subject x
      where x.branch_id = s.branch_id
        and x.canonical_name = regexp_replace(s.canonical_name, 'SEM2', 'SEM1')
        and x.id <> s.id
    )
)
delete from public.subject_branch sb using dupes d where sb.subject_id = d.id;
with dupes as (
  select s.id from public.subject s
  where s.canonical_name ~ '-SEM2-[1-9]?B[A-Z]{2,6}[0-9]{3}[0-9]{3}$'
    and not exists (select 1 from public.subject_alias a where a.subject_id = s.id)
    and exists (
      select 1 from public.subject x
      where x.branch_id = s.branch_id
        and x.canonical_name = regexp_replace(s.canonical_name, 'SEM2', 'SEM1')
        and x.id <> s.id
    )
)
delete from public.subject s using dupes d where s.id = d.id;
