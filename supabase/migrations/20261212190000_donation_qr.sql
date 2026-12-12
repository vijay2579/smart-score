ALTER TABLE public.paywall_settings
  ADD COLUMN IF NOT EXISTS donation_qr_path TEXT;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'donation-qr',
  'donation-qr',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "donation_qr_public_read" ON storage.objects;
CREATE POLICY "donation_qr_public_read"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'donation-qr');

DROP POLICY IF EXISTS "admin_manage_donation_qr_insert" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'donation-qr' AND public.is_admin_user());

DROP POLICY IF EXISTS "admin_manage_donation_qr_update" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'donation-qr' AND public.is_admin_user())
  WITH CHECK (bucket_id = 'donation-qr' AND public.is_admin_user());

DROP POLICY IF EXISTS "admin_manage_donation_qr_delete" ON storage.objects;
CREATE POLICY "admin_manage_donation_qr_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'donation-qr' AND public.is_admin_user());
