-- Link students to Supabase Auth users and enable username login

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS username VARCHAR(50) UNIQUE;

-- Resolve username or email to the email used for Supabase Auth login
CREATE OR REPLACE FUNCTION public.get_login_email(login_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result_email TEXT;
BEGIN
  IF login_identifier IS NULL OR trim(login_identifier) = '' THEN
    RETURN NULL;
  END IF;

  IF login_identifier LIKE '%@%' THEN
    RETURN lower(trim(login_identifier));
  END IF;

  SELECT email INTO result_email
  FROM students
  WHERE lower(username) = lower(trim(login_identifier))
  LIMIT 1;

  RETURN result_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_login_email(TEXT) TO anon, authenticated;

ALTER TABLE students ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students can view own profile"
  ON students FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Students can insert own profile"
  ON students FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Students can update own profile"
  ON students FOR UPDATE
  USING (auth.uid() = user_id);
