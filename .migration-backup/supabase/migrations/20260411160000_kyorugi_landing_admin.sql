-- ============================================================
-- Migration: Landing Page Admin + Kyorugi Competition Modules
-- Timestamp: 20260411160000
-- ============================================================

-- ── Landing Page Content ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.landing_content (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_key   TEXT NOT NULL UNIQUE,
  section_type  TEXT NOT NULL DEFAULT 'text',
  title         TEXT,
  subtitle      TEXT,
  body          TEXT,
  image_url     TEXT,
  image_alt     TEXT,
  button_label  TEXT,
  button_url    TEXT,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  updated_by    UUID REFERENCES public.user_profiles(id),
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.landing_partners (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  logo_url    TEXT,
  website_url TEXT,
  partner_type TEXT DEFAULT 'partner',
  is_active   BOOLEAN DEFAULT true,
  sort_order  INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.landing_ads (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title        TEXT NOT NULL,
  description  TEXT,
  image_url    TEXT,
  event_id     UUID REFERENCES public.tkd_events(id) ON DELETE SET NULL,
  link_url     TEXT,
  is_active    BOOLEAN DEFAULT true,
  display_from DATE,
  display_to   DATE,
  sort_order   INTEGER DEFAULT 0,
  created_at   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ── Kyorugi Competition Registration ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.kyorugi_registrations (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  club_name         TEXT NOT NULL DEFAULT '',
  registrant_type   TEXT NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual','team')),
  -- Athlete info
  athlete_id        UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name      TEXT NOT NULL DEFAULT '',
  athlete_license   TEXT DEFAULT '',
  athlete_dob       DATE,
  athlete_gender    TEXT DEFAULT 'H',
  weight_category   TEXT DEFAULT '',
  age_category      TEXT DEFAULT '',
  belt_grade        TEXT DEFAULT '',
  id_photo_url      TEXT,
  -- Coach info (max 2 per club per competition)
  coach1_name       TEXT DEFAULT '',
  coach1_license    TEXT DEFAULT '',
  coach2_name       TEXT DEFAULT '',
  coach2_license    TEXT DEFAULT '',
  -- Team info (for team registrations)
  team_name         TEXT DEFAULT '',
  team_members      JSONB DEFAULT '[]'::jsonb,
  -- Status
  registration_status TEXT NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending','approved','rejected','waitlisted')),
  payment_status    TEXT NOT NULL DEFAULT 'en_attente' CHECK (payment_status IN ('en_attente','payé','exonéré')),
  notes             TEXT DEFAULT '',
  submitted_by      UUID REFERENCES public.user_profiles(id),
  reviewed_by       UUID REFERENCES public.user_profiles(id),
  reviewed_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ── Kyorugi Match Management ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.kyorugi_categories (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  gender          TEXT DEFAULT 'H' CHECK (gender IN ('H','F','Mixte')),
  age_group       TEXT DEFAULT '',
  weight_min      NUMERIC DEFAULT 0,
  weight_max      NUMERIC DEFAULT 999,
  format          TEXT DEFAULT 'individual' CHECK (format IN ('individual','team')),
  max_teams       INTEGER DEFAULT 0,
  is_active       BOOLEAN DEFAULT true,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.kyorugi_matches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_id     UUID REFERENCES public.kyorugi_categories(id) ON DELETE SET NULL,
  round_name      TEXT NOT NULL DEFAULT '',
  match_number    INTEGER NOT NULL DEFAULT 1,
  tatami          INTEGER DEFAULT 1,
  scheduled_time  TIMESTAMPTZ,
  -- Red corner
  red_athlete_id  UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  red_name        TEXT DEFAULT '',
  red_club        TEXT DEFAULT '',
  red_score       INTEGER DEFAULT 0,
  red_penalties   INTEGER DEFAULT 0,
  -- Blue corner
  blue_athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  blue_name       TEXT DEFAULT '',
  blue_club       TEXT DEFAULT '',
  blue_score      INTEGER DEFAULT 0,
  blue_penalties  INTEGER DEFAULT 0,
  -- Result
  winner_side     TEXT CHECK (winner_side IN ('red','blue','draw')),
  win_method      TEXT DEFAULT '' CHECK (win_method IN ('','points','gam_jeom','RSC','DSQ','withdrawal')),
  match_status    TEXT NOT NULL DEFAULT 'scheduled' CHECK (match_status IN ('scheduled','in_progress','completed','cancelled')),
  duration_secs   INTEGER DEFAULT 0,
  notes           TEXT DEFAULT '',
  recorded_by     UUID REFERENCES public.user_profiles(id),
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Team competition
CREATE TABLE IF NOT EXISTS public.kyorugi_teams (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id  UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_id     UUID REFERENCES public.kyorugi_categories(id) ON DELETE SET NULL,
  club_id         UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  team_name       TEXT NOT NULL DEFAULT '',
  members         JSONB DEFAULT '[]'::jsonb,
  coach_name      TEXT DEFAULT '',
  registration_id UUID REFERENCES public.kyorugi_registrations(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ── Indexes ───────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_competition ON public.kyorugi_registrations(competition_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_reg_club ON public.kyorugi_registrations(club_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_competition ON public.kyorugi_matches(competition_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_matches_category ON public.kyorugi_matches(category_id);
CREATE INDEX IF NOT EXISTS idx_kyorugi_categories_competition ON public.kyorugi_categories(competition_id);
CREATE INDEX IF NOT EXISTS idx_landing_partners_active ON public.landing_partners(is_active);
CREATE INDEX IF NOT EXISTS idx_landing_ads_active ON public.landing_ads(is_active);

-- ── RLS ───────────────────────────────────────────────────────────────────────

ALTER TABLE public.landing_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.landing_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.landing_ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_teams ENABLE ROW LEVEL SECURITY;

-- Landing content: public read, authenticated write
DROP POLICY IF EXISTS "public_read_landing_content" ON public.landing_content;
CREATE POLICY "public_read_landing_content" ON public.landing_content FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "auth_write_landing_content" ON public.landing_content;
CREATE POLICY "auth_write_landing_content" ON public.landing_content FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_landing_partners" ON public.landing_partners;
CREATE POLICY "public_read_landing_partners" ON public.landing_partners FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "auth_write_landing_partners" ON public.landing_partners;
CREATE POLICY "auth_write_landing_partners" ON public.landing_partners FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "public_read_landing_ads" ON public.landing_ads;
CREATE POLICY "public_read_landing_ads" ON public.landing_ads FOR SELECT TO public USING (true);
DROP POLICY IF EXISTS "auth_write_landing_ads" ON public.landing_ads;
CREATE POLICY "auth_write_landing_ads" ON public.landing_ads FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Kyorugi registrations
DROP POLICY IF EXISTS "auth_read_kyorugi_reg" ON public.kyorugi_registrations;
CREATE POLICY "auth_read_kyorugi_reg" ON public.kyorugi_registrations FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_write_kyorugi_reg" ON public.kyorugi_registrations;
CREATE POLICY "auth_write_kyorugi_reg" ON public.kyorugi_registrations FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_read_kyorugi_categories" ON public.kyorugi_categories;
CREATE POLICY "auth_read_kyorugi_categories" ON public.kyorugi_categories FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_write_kyorugi_categories" ON public.kyorugi_categories;
CREATE POLICY "auth_write_kyorugi_categories" ON public.kyorugi_categories FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_read_kyorugi_matches" ON public.kyorugi_matches;
CREATE POLICY "auth_read_kyorugi_matches" ON public.kyorugi_matches FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_write_kyorugi_matches" ON public.kyorugi_matches;
CREATE POLICY "auth_write_kyorugi_matches" ON public.kyorugi_matches FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "auth_read_kyorugi_teams" ON public.kyorugi_teams;
CREATE POLICY "auth_read_kyorugi_teams" ON public.kyorugi_teams FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "auth_write_kyorugi_teams" ON public.kyorugi_teams;
CREATE POLICY "auth_write_kyorugi_teams" ON public.kyorugi_teams FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ── Seed landing content defaults ─────────────────────────────────────────────

INSERT INTO public.landing_content (section_key, section_type, title, subtitle, body, sort_order)
VALUES
  ('hero', 'hero', 'Fédération Nationale de Taekwondo', 'Plateforme officielle de gestion', 'Compétitions Kyorugi, Poomsae et Casse — grades et formations certifiées.', 1),
  ('about', 'text', 'À propos de la Fédération', 'Notre mission', 'La Fédération Nationale de Taekwondo œuvre pour le développement et la promotion du Taekwondo sur tout le territoire national.', 2),
  ('stats', 'stats', 'Chiffres clés', NULL, NULL, 3)
ON CONFLICT (section_key) DO NOTHING;
