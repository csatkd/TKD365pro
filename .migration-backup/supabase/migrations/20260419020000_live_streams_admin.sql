-- Live Streams Admin Management
-- Allows admins to configure, enable/disable, and monitor live streams per competition/tatami

CREATE TABLE IF NOT EXISTS public.live_streams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name TEXT NOT NULL,
  tatami_number INTEGER NOT NULL DEFAULT 1,
  tatami_label TEXT NOT NULL DEFAULT 'Tatami 1',
  platform TEXT NOT NULL DEFAULT 'youtube' CHECK (platform IN ('youtube', 'facebook', 'custom')),
  stream_id TEXT NOT NULL DEFAULT '',
  stream_label TEXT NOT NULL DEFAULT '',
  is_live BOOLEAN NOT NULL DEFAULT false,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  viewer_count INTEGER NOT NULL DEFAULT 0,
  stream_quality TEXT NOT NULL DEFAULT 'HD' CHECK (stream_quality IN ('SD', 'HD', 'FHD', '4K')),
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_live_streams_competition_id ON public.live_streams(competition_id);
CREATE INDEX IF NOT EXISTS idx_live_streams_is_live ON public.live_streams(is_live);
CREATE INDEX IF NOT EXISTS idx_live_streams_is_enabled ON public.live_streams(is_enabled);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.update_live_streams_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_live_streams_updated_at ON public.live_streams;
CREATE TRIGGER trg_live_streams_updated_at
  BEFORE UPDATE ON public.live_streams
  FOR EACH ROW EXECUTE FUNCTION public.update_live_streams_updated_at();

ALTER TABLE public.live_streams ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "live_streams_public_read" ON public.live_streams;
CREATE POLICY "live_streams_public_read"
  ON public.live_streams FOR SELECT TO public USING (true);

DROP POLICY IF EXISTS "live_streams_auth_manage" ON public.live_streams;
CREATE POLICY "live_streams_auth_manage"
  ON public.live_streams FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

-- Mock data
DO $$
DECLARE
  comp_id UUID;
  admin_id UUID;
BEGIN
  SELECT id INTO comp_id FROM public.competitions LIMIT 1;
  SELECT id INTO admin_id FROM public.user_profiles LIMIT 1;

  IF comp_id IS NOT NULL THEN
    INSERT INTO public.live_streams (id, competition_id, competition_name, tatami_number, tatami_label, platform, stream_id, stream_label, is_live, is_enabled, viewer_count, stream_quality, created_by)
    VALUES
      (gen_random_uuid(), comp_id, 'Championnat National Kyorugi U18', 1, 'Tatami 1', 'youtube', '', 'Tatami 1 — Kyorugi U18', false, true, 0, 'HD', admin_id),
      (gen_random_uuid(), comp_id, 'Championnat National Kyorugi U18', 2, 'Tatami 2', 'youtube', '', 'Tatami 2 — Kyorugi U18', false, true, 0, 'HD', admin_id),
      (gen_random_uuid(), comp_id, 'Championnat National Kyorugi U18', 3, 'Tatami 3', 'facebook', '', 'Tatami 3 — Poomsae', false, false, 0, 'FHD', admin_id)
    ON CONFLICT (id) DO NOTHING;
  ELSE
    INSERT INTO public.live_streams (id, competition_id, competition_name, tatami_number, tatami_label, platform, stream_id, stream_label, is_live, is_enabled, viewer_count, stream_quality)
    VALUES
      (gen_random_uuid(), NULL, 'Championnat National Kyorugi U18', 1, 'Tatami 1', 'youtube', '', 'Tatami 1 — Kyorugi U18', false, true, 0, 'HD'),
      (gen_random_uuid(), NULL, 'Championnat National Kyorugi U18', 2, 'Tatami 2', 'youtube', '', 'Tatami 2 — Kyorugi U18', false, true, 0, 'HD'),
      (gen_random_uuid(), NULL, 'Open Poomsae Ligue Nord', 1, 'Tatami 1', 'facebook', '', 'Tatami 1 — Poomsae', false, false, 0, 'FHD')
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Mock data insertion failed: %', SQLERRM;
END $$;
