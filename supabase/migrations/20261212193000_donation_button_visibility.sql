ALTER TABLE public.paywall_settings
  ADD COLUMN IF NOT EXISTS donation_button_enabled BOOLEAN NOT NULL DEFAULT true;
