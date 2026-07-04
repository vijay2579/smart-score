  -- 1. Ensure the pg_net extension is correctly initialized inside the extensions schema
create extension if not exists pg_net with schema extensions;

-- 2. Update your trigger function to explicitly reference extensions.net.http_post
create or replace function public.trigger_parse_question_paper()
returns trigger
language plpgsql
security definer
as $$
begin
  -- Added the explicit 'extensions.' schema prefix to the net.http_post call
  perform extensions.net.http_post(
    url := 'https://mbayhttlfcjixhkbmpoc.supabase.co/functions/v1/parse-question-paper',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1iYXlodHRsZmNqaXhoa2JtcG9jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE0MzQ0NzYsImV4cCI6MjA5NzAxMDQ3Nn0.S-uhIt2zUlTX-UOt950wFy3wpND2NLo0Y4UZXY9SUAs' 
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'question_paper',
      'record', to_jsonb(new)
    ),
    timeout_ms := 5000
  );

  return new;
end;
$$;