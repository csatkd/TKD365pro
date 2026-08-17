-- ─── Federation Broadcast Center ─────────────────────────────────────────────
-- Tables: federation_broadcasts, broadcast_deliveries
-- Timestamp: 20260510180000

-- ─── Types ────────────────────────────────────────────────────────────────────

DROP TYPE IF EXISTS public.broadcast_type_enum CASCADE;
CREATE TYPE public.broadcast_type_enum AS ENUM ('announcement', 'reminder', 'alert', 'info');

DROP TYPE IF EXISTS public.broadcast_status_enum CASCADE;
CREATE TYPE public.broadcast_status_enum AS ENUM ('draft', 'scheduled', 'sent', 'cancelled');

DROP TYPE IF EXISTS public.broadcast_priority_enum CASCADE;
CREATE TYPE public.broadcast_priority_enum AS ENUM ('high', 'medium', 'low');

DROP TYPE IF EXISTS public.delivery_status_enum CASCADE;
CREATE TYPE public.delivery_status_enum AS ENUM ('pending', 'delivered', 'read', 'failed');

-- ─── Core Table ───────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.federation_broadcasts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title             TEXT NOT NULL,
  message           TEXT NOT NULL,
  broadcast_type    public.broadcast_type_enum NOT NULL DEFAULT 'announcement',
  priority          public.broadcast_priority_enum NOT NULL DEFAULT 'medium',
  status            public.broadcast_status_enum NOT NULL DEFAULT 'draft',
  recipient_groups  TEXT[] NOT NULL DEFAULT ARRAY['all'],
  scheduled_at      TIMESTAMPTZ,
  sent_at           TIMESTAMPTZ,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  total_recipients  INTEGER NOT NULL DEFAULT 0,
  delivered_count   INTEGER NOT NULL DEFAULT 0,
  read_count        INTEGER NOT NULL DEFAULT 0,
  meta              JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Delivery Tracking Table ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.broadcast_deliveries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id    UUID NOT NULL REFERENCES public.federation_broadcasts(id) ON DELETE CASCADE,
  recipient_id    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  recipient_role  TEXT NOT NULL DEFAULT 'unknown',
  status          public.delivery_status_enum NOT NULL DEFAULT 'pending',
  delivered_at    TIMESTAMPTZ,
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Indexes ──────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_federation_broadcasts_status ON public.federation_broadcasts(status);
CREATE INDEX IF NOT EXISTS idx_federation_broadcasts_created_at ON public.federation_broadcasts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_federation_broadcasts_created_by ON public.federation_broadcasts(created_by);
CREATE INDEX IF NOT EXISTS idx_federation_broadcasts_scheduled_at ON public.federation_broadcasts(scheduled_at) WHERE scheduled_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_broadcast_deliveries_broadcast_id ON public.broadcast_deliveries(broadcast_id);
CREATE INDEX IF NOT EXISTS idx_broadcast_deliveries_recipient_id ON public.broadcast_deliveries(recipient_id);

-- ─── Updated At Trigger ───────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_federation_broadcasts_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_federation_broadcasts_updated_at ON public.federation_broadcasts;
CREATE TRIGGER trg_federation_broadcasts_updated_at
  BEFORE UPDATE ON public.federation_broadcasts
  FOR EACH ROW EXECUTE FUNCTION public.update_federation_broadcasts_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────────

ALTER TABLE public.federation_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.broadcast_deliveries ENABLE ROW LEVEL SECURITY;

-- federation_broadcasts: all authenticated users can read; only federation/ligue can write
DROP POLICY IF EXISTS "staff_read_federation_broadcasts" ON public.federation_broadcasts;
CREATE POLICY "staff_read_federation_broadcasts"
  ON public.federation_broadcasts
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "federation_manage_broadcasts" ON public.federation_broadcasts;
CREATE POLICY "federation_manage_broadcasts"
  ON public.federation_broadcasts
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- broadcast_deliveries: recipients can read their own; federation can read all
DROP POLICY IF EXISTS "recipients_read_own_deliveries" ON public.broadcast_deliveries;
CREATE POLICY "recipients_read_own_deliveries"
  ON public.broadcast_deliveries
  FOR SELECT
  TO authenticated
  USING (
    recipient_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

DROP POLICY IF EXISTS "federation_manage_deliveries" ON public.broadcast_deliveries;
CREATE POLICY "federation_manage_deliveries"
  ON public.broadcast_deliveries
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_profiles up
      WHERE up.id = auth.uid()
        AND up.role IN ('federation', 'ligue')
    )
  );

-- ─── Realtime ─────────────────────────────────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND tablename = 'federation_broadcasts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.federation_broadcasts;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Could not add federation_broadcasts to realtime: %', SQLERRM;
END $$;

-- ─── Mock Data ────────────────────────────────────────────────────────────────

DO $$
DECLARE
  existing_user_id UUID;
  comp_id UUID;
  b1_id UUID := gen_random_uuid();
  b2_id UUID := gen_random_uuid();
  b3_id UUID := gen_random_uuid();
  b4_id UUID := gen_random_uuid();
BEGIN
  SELECT id INTO existing_user_id FROM public.user_profiles LIMIT 1;
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;

  IF existing_user_id IS NOT NULL THEN
    INSERT INTO public.federation_broadcasts (id, title, message, broadcast_type, priority, status, recipient_groups, sent_at, created_by, competition_id, total_recipients, delivered_count, read_count)
    VALUES
      (b1_id,
       'Clôture des inscriptions — Championnat National 2026',
       'Rappel important : les inscriptions pour le Championnat National 2026 ferment dans 48 heures. Assurez-vous que tous vos dossiers sont complets et soumis avant la date limite.',
       'reminder', 'high', 'sent',
       ARRAY['athletes', 'coaches', 'club'],
       NOW() - INTERVAL '2 days',
       existing_user_id, comp_id, 245, 238, 189),

      (b2_id,
       'Modification du règlement — Catégories Poids Kyorugi',
       'Suite à la réunion du comité technique, les catégories de poids pour la saison 2026 ont été mises à jour. Veuillez consulter le document officiel disponible dans la section Documents Fédéraux.',
       'announcement', 'medium', 'sent',
       ARRAY['all'],
       NOW() - INTERVAL '5 days',
       existing_user_id, NULL, 512, 498, 321),

      (b3_id,
       'Alerte — Vérification des licences obligatoire avant compétition',
       'Attention : toutes les licences doivent être vérifiées et validées avant le jour J. Les athlètes sans licence valide ne pourront pas participer. Contactez votre club immédiatement.',
       'alert', 'high', 'scheduled',
       ARRAY['athletes', 'coaches'],
       NULL,
       existing_user_id, comp_id, 0, 0, 0),

      (b4_id,
       'Information — Nouveau système de notation Poomsae',
       'La fédération a adopté le nouveau système de notation électronique pour les épreuves de Poomsae. Une formation en ligne sera disponible dès la semaine prochaine.',
       'info', 'low', 'draft',
       ARRAY['arbitre', 'staff'],
       NULL,
       existing_user_id, NULL, 0, 0, 0)
    ON CONFLICT (id) DO NOTHING;

    -- Mock deliveries for sent broadcast b1
    INSERT INTO public.broadcast_deliveries (broadcast_id, recipient_id, recipient_role, status, delivered_at, read_at)
    VALUES
      (b1_id, existing_user_id, 'athlete', 'read', NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day'),
      (b1_id, existing_user_id, 'coach', 'delivered', NOW() - INTERVAL '2 days', NULL),
      (b1_id, existing_user_id, 'club', 'read', NOW() - INTERVAL '2 days', NOW() - INTERVAL '20 hours')
    ON CONFLICT (id) DO NOTHING;
  ELSE
    RAISE NOTICE 'No user_profiles found. Skipping mock broadcast data.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
