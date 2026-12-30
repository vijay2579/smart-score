-- Ensure the single parse slot exists; acquire_paper_parse_slot returns NULL
-- (and parse-question-paper answers 503 "queue busy") when the table is empty.
insert into public.paper_parse_slot (id, paper_id, locked_at)
values (1, null, null)
on conflict (id) do nothing;
