-- Admin Event Panel: ensure required columns exist on tkd_events and competition_brackets

-- Add registration_deadline to tkd_events if missing
ALTER TABLE public.tkd_events
  ADD COLUMN IF NOT EXISTS registration_deadline DATE,
  ADD COLUMN IF NOT EXISTS max_participants INTEGER,
  ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'brouillon';

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_tkd_events_status ON public.tkd_events(status);
CREATE INDEX IF NOT EXISTS idx_tkd_events_date_start ON public.tkd_events(date_start);
CREATE INDEX IF NOT EXISTS idx_competition_brackets_competition_id ON public.competition_brackets(competition_id);
CREATE INDEX IF NOT EXISTS idx_competition_categories_competition_id ON public.competition_categories(competition_id);

-- Ensure competition_brackets has required columns
ALTER TABLE public.competition_brackets
  ADD COLUMN IF NOT EXISTS category_name TEXT,
  ADD COLUMN IF NOT EXISTS bracket_type TEXT DEFAULT 'single_elimination',
  ADD COLUMN IF NOT EXISTS participants_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_generated BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS generated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- RLS: allow staff to manage tkd_events
DROP POLICY IF EXISTS "staff_manage_tkd_events" ON public.tkd_events;
CREATE POLICY "staff_manage_tkd_events"
  ON public.tkd_events
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- RLS: allow staff to manage competition_brackets
DROP POLICY IF EXISTS "staff_manage_competition_brackets" ON public.competition_brackets;
CREATE POLICY "staff_manage_competition_brackets"
  ON public.competition_brackets
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);
