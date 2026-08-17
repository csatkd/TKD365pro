-- Migration: Add payment_link column to participation_fees
-- Timestamp: 20260412080000

ALTER TABLE public.participation_fees
ADD COLUMN IF NOT EXISTS payment_link TEXT;

-- Index for quick lookup by payment link
CREATE INDEX IF NOT EXISTS idx_participation_fees_payment_link
ON public.participation_fees(payment_link)
WHERE payment_link IS NOT NULL;
