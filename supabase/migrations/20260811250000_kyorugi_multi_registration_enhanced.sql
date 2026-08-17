-- ─── Enhanced Kyorugi Multi-Athlete Registration ─────────────────────────────
-- Adds payment_amount, payment_method, payment_reference to kyorugi_registrations

ALTER TABLE public.kyorugi_registrations
  ADD COLUMN IF NOT EXISTS payment_amount NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'espèces',
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;

-- Index for payment tracking queries
CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_payment_status
  ON public.kyorugi_registrations(payment_status, competition_id);

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_payment_method
  ON public.kyorugi_registrations(payment_method);
