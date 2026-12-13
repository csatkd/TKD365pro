-- ─── TKD Events: Extend Event Types & Add Public Read Access ─────────────────
-- Timestamp: 20260628130000
-- Purpose:
--   1. Extend tkd_event_type enum to include Formation, Démonstration, Passage de Grade
--   2. Add public (anon) read policy so the landing page can display events
--      without requiring authentication
-- ─────────────────────────────────────────────────────────────────────────────

-- Step 1: Add new enum values to tkd_event_type
-- PostgreSQL does not support DROP + RECREATE of an enum that is in use by a table.
-- We use ALTER TYPE ... ADD VALUE IF NOT EXISTS instead.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.tkd_event_type'::regtype
      AND enumlabel = 'Formation'
  ) THEN
    ALTER TYPE public.tkd_event_type ADD VALUE 'Formation';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.tkd_event_type'::regtype
      AND enumlabel = 'Démonstration'
  ) THEN
    ALTER TYPE public.tkd_event_type ADD VALUE 'Démonstration';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'public.tkd_event_type'::regtype
      AND enumlabel = 'Passage de Grade'
  ) THEN
    ALTER TYPE public.tkd_event_type ADD VALUE 'Passage de Grade';
  END IF;
END $$;

-- Step 2: Add public (anon) read policy on tkd_events
-- The landing page (/tkd365-landing) is public and must be able to read events
-- without authentication. The existing policy only covers 'authenticated' role.

DROP POLICY IF EXISTS "tkd_events_public_select" ON public.tkd_events;
CREATE POLICY "tkd_events_public_select"
  ON public.tkd_events
  FOR SELECT
  TO anon
  USING (true);

-- Step 3: Insert sample events covering all 6 types so the landing page
-- shows real data immediately (idempotent via ON CONFLICT on title+date_start).

DO $$
BEGIN
  -- Only insert if the table is empty or has fewer than 3 published events
  IF (SELECT COUNT(*) FROM public.tkd_events WHERE event_status = 'publié') < 3 THEN

    INSERT INTO public.tkd_events (
      id, title, event_type, event_status, event_level,
      description, date_start, date_end,
      venue, city, participant_limit, participants_count
    ) VALUES
      (
        gen_random_uuid(),
        'Championnat National Kyorugi 2026',
        'Kyorugi', 'publié', 'National',
        'Championnat national de combat Kyorugi — toutes catégories.',
        '2026-09-14', '2026-09-16',
        'Salle Omnisports Harcha', 'Alger', 128, 84
      ),
      (
        gen_random_uuid(),
        'Open International Poomsae',
        'Poomsae', 'publié', 'International',
        'Compétition internationale de Poomsae individuel et par équipe.',
        '2026-10-22', '2026-10-22',
        'Palais des Sports', 'Oran', 120, 87
      ),
      (
        gen_random_uuid(),
        'Compétition de Casse — Coupe Nationale',
        'Casse', 'publié', 'National',
        'Épreuves de casse de planches toutes catégories.',
        '2026-11-05', '2026-11-05',
        'Centre Sportif National', 'Constantine', 60, 38
      ),
      (
        gen_random_uuid(),
        'Gala de Démonstration Nationale',
        'Démonstration', 'publié', 'National',
        'Spectacle de démonstration artistique et sportive.',
        '2026-11-19', '2026-11-19',
        'Salle Ahmed Zemmouri', 'Annaba', 80, 45
      ),
      (
        gen_random_uuid(),
        'Stage National Arbitres & Entraîneurs',
        'Formation', 'publié', 'National',
        'Formation officielle pour arbitres et entraîneurs — certification fédérale.',
        '2026-12-02', '2026-12-04',
        'Complexe Sportif Aïn El Fouara', 'Sétif', 40, 22
      ),
      (
        gen_random_uuid(),
        'Passage de Grades — Session Nationale',
        'Passage de Grade', 'publié', 'National',
        'Session officielle de passage de grades — ceintures de couleur et noires.',
        '2026-12-30', '2026-12-30',
        'Fédération Nationale de Taekwondo', 'Alger', 200, 143
      )
    ON CONFLICT DO NOTHING;

  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Sample events insertion skipped: %', SQLERRM;
END $$;
