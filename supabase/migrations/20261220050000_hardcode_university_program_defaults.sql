-- App serves VTU B.E. only: fix university/program for every profile.
UPDATE public.app_user
SET university_id = '3ab5faeb-746d-471e-a626-bfa79ce126b3',
    program_id    = 'a4f19e30-8dea-42ba-9f6c-8731daf3eae8'
WHERE university_id IS DISTINCT FROM '3ab5faeb-746d-471e-a626-bfa79ce126b3'
   OR program_id    IS DISTINCT FROM 'a4f19e30-8dea-42ba-9f6c-8731daf3eae8';
ALTER TABLE public.app_user ALTER COLUMN university_id SET DEFAULT '3ab5faeb-746d-471e-a626-bfa79ce126b3';
ALTER TABLE public.app_user ALTER COLUMN program_id    SET DEFAULT 'a4f19e30-8dea-42ba-9f6c-8731daf3eae8';
ALTER TABLE public.app_user ALTER COLUMN university_id SET NOT NULL;
ALTER TABLE public.app_user ALTER COLUMN program_id    SET NOT NULL;
