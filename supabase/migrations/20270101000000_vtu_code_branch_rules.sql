-- Option B: VTU subject-code stream -> app branch mapping.
-- New branches (Aeronautical, Marine, VLSI Design), rule table, and a trigger
-- that re-links a subject when a Sem 3+ alias (code) is added.
insert into branch (program_id, name, code, is_common, is_active)
select (select program_id from branch where code='CSE' limit 1), v.name, v.code, false, true
from (values ('Aeronautical Engineering','AERO'),('Marine Engineering','MARINE'),('Electronics Engg (VLSI Design & Technology)','VLSI')) v(name,code)
where not exists (select 1 from branch b where b.code=v.code);
create table if not exists vtu_branch_rule (prefix text primary key, app_branches text[] not null, label text);
insert into vtu_branch_rule(prefix, app_branches, label) values
 ('BCS', array['CSE','ISE','AI & ML','AI & DS','DS'], 'CS stream shared'),('BAI', array['AI & ML','AI & DS'], 'AI & ML'),
 ('BAD', array['AI & DS','AI & ML'], 'AI & DS'),('BDS', array['DS','AI & DS'], 'Data Science'),
 ('BMATCS', array['CSE','ISE','AI & ML','AI & DS','DS'], 'Maths-III CS'),('BMATC', array['CIVIL'], 'Maths Civil'),
 ('BMATE', array['EEE'], 'Maths EEE'),('BMATEC', array['EC'], 'Maths EC'),('BMATM', array['MECH'], 'Maths Mech'),
 ('BCV', array['CIVIL'], 'Civil'),('BME', array['MECH'], 'Mechanical'),('BEC', array['EC'], 'ECE'),('BEE', array['EEE'], 'EEE'),
 ('BTE', array['TE'], 'E&TC'),('BBT', array['BT'], 'BT'),('BCH', array['CHEM'], 'Chemical'),('BIS', array['ISE'], 'ISE'),
 ('BCG', array['CSD'], 'CSD'),('BCB', array['CSBS'], 'CSBS'),('BCM', array['EC'], 'Computer & Comm -> ECE'),
 ('BCO', array['CSE'], 'CSE IoT'),('BCA', array['CSE'], 'CSE AI'),('BCY', array['CSE'], 'Cyber Sec'),('BIC', array['CSE'], 'IoT & Cyber Sec'),
 ('BVL', array['VLSI','EC'], 'VLSI Design'),('BMT', array['MECH'], 'Mechatronics -> Mech'),('BAU', array['MECH'], 'Automobile -> Mech'),
 ('BBM', array['MECH'], 'Biomedical -> Mech'),('BMR', array['MARINE'], 'Marine'),('BAE', array['AERO'], 'Aeronautical'),
 ('BRI', array['RAI'], 'Robotics & AI'),('BR1', array['RAI'], 'Robotics & AI (BR1)'),('BEI', array['EIE'], 'E&I')
on conflict (prefix) do update set app_branches=excluded.app_branches, label=excluded.label;
create or replace function vtu_branch_codes_for(p_code text) returns text[]
language sql stable as $$
  select r.app_branches from vtu_branch_rule r
  where regexp_replace(upper(coalesce(p_code,'')),'[^A-Z0-9]','','g') like r.prefix || '%'
  order by length(r.prefix) desc limit 1;
$$;
create or replace function apply_vtu_branch_rule(p_subject_id uuid, p_code text) returns void
language plpgsql security definer set search_path to 'public' as $$
declare v text[]; c text;
begin
  v := vtu_branch_codes_for(p_code);
  if v is null then return; end if;
  delete from subject_branch where subject_id=p_subject_id and source='is_common';
  foreach c in array v loop
    insert into subject_branch(subject_id, branch_id, source)
    select p_subject_id, b.id, 'vtu_code' from branch b where b.code=c and b.is_active
    on conflict (subject_id, branch_id) do nothing;
  end loop;
end $$;
create or replace function subject_alias_apply_branch_rule() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin perform apply_vtu_branch_rule(new.subject_id, new.code); return new; end $$;
drop trigger if exists subject_alias_branch_rule on subject_alias;
create trigger subject_alias_branch_rule after insert or update of code on subject_alias
for each row when (new.semester >= 3) execute function subject_alias_apply_branch_rule();
-- one-time backfill
select apply_vtu_branch_rule(a.subject_id, a.code)
from subject_alias a join scheme s on s.id=a.scheme_id
where s.name in ('2022 Scheme','2025 Scheme') and a.semester >= 3;
