-- ─── Enhanced Athlete Registration Workflow ─────────────────────────────────
-- Adds competition_id link to public_registrations for end-to-end workflow
-- Adds payment_mode to competition_public_entries for athlete self-service
-- Adds public read access to competitions (published only) for registration portal
-- Timestamp: 20260716071000

-- ─── 1. Link public_registrations to competitions ─────────────────────────────

ALTER TABLE public.public_registrations
  ADD COLUMN IF NOT EXISTS competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL;

-- ─── 2. Add payment_mode to competition_public_entries ────────────────────────

ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS payment_mode TEXT DEFAULT NULL;

-- ─── 3. Add age_weight_template_id to competition_public_entries ──────────────

ALTER TABLE public.competition_public_entries
  ADD COLUMN IF NOT EXISTS age_weight_template_id UUID REFERENCES public.kyorugi_age_weight_templates(id) ON DELETE SET NULL;

-- ─── 4. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_public_registrations_competition_id
  ON public.public_registrations (competition_id);

CREATE INDEX IF NOT EXISTS idx_cpe_payment_mode
  ON public.competition_public_entries (payment_mode);

-- ─── 5. RLS: Allow public read of published competitions (for portal) ─────────

DROP POLICY IF EXISTS "public_read_published_competitions" ON public.competitions;
CREATE POLICY "public_read_published_competitions"
  ON public.competitions
  FOR SELECT
  TO public
  USING (published = true);

-- ─── 6. RLS: Allow public read of kyorugi_age_weight_templates ───────────────

DROP POLICY IF EXISTS "public_read_kyorugi_templates" ON public.kyorugi_age_weight_templates;
CREATE POLICY "public_read_kyorugi_templates"
  ON public.kyorugi_age_weight_templates
  FOR SELECT
  TO public
  USING (is_active = true);

-- ─── 7. RLS: Allow public read of poomsae_categories ─────────────────────────

DROP POLICY IF EXISTS "public_read_poomsae_categories" ON public.poomsae_categories;
CREATE POLICY "public_read_poomsae_categories"
  ON public.poomsae_categories
  FOR SELECT
  TO public
  USING (true);

-- ─── 8. RLS: Allow public read of casse_categories ───────────────────────────

DROP POLICY IF EXISTS "public_read_casse_categories" ON public.casse_categories;
CREATE POLICY "public_read_casse_categories"
  ON public.casse_categories
  FOR SELECT
  TO public
  USING (true);

-- ─── 9. RLS: Allow public insert into competition_public_entries ──────────────

DROP POLICY IF EXISTS "public_insert_competition_entries" ON public.competition_public_entries;
CREATE POLICY "public_insert_competition_entries"
  ON public.competition_public_entries
  FOR INSERT
  TO public
  WITH CHECK (true);

-- ─── 10. RLS: Allow public insert into competition_entry_payments ─────────────

DROP POLICY IF EXISTS "public_insert_entry_payments" ON public.competition_entry_payments;
CREATE POLICY "public_insert_entry_payments"
  ON public.competition_entry_payments
  FOR INSERT
  TO public
  WITH CHECK (true);
