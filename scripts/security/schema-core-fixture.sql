-- PHASE 18: FIXTURE LOCALE JETABLE EXCLUSIVEMENT.
-- Cette proposition partielle N'EST PAS une migration Supabase et ne doit
-- jamais être exécutée sur un environnement réel, même de préproduction.
-- Aucune donnée historique, aucun accès client, aucun trigger/RPC repris.
BEGIN;
DO $fixture_guard$
BEGIN
  IF current_database() <> 'tkd365_phase18_fixture'
     OR current_user <> 'fixture_admin'
     OR current_setting('tkd365.phase18_fixture', true) IS DISTINCT FROM 'local-disposable'
     OR inet_server_addr() IS NOT NULL
     OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                  WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f'))
  THEN RAISE EXCEPTION 'phase18 requires a fresh isolated disposable fixture';
  END IF;
END;
$fixture_guard$;

-- Source : 20260406144357_tkd_auth_federation_roles.sql
CREATE TYPE public.federation_role AS ENUM (
  'federation',
  'ligue',
  'club',
  'coach',
  'arbitre',
  'maitre',
  'athlete'
);

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TYPE public.athlete_status AS ENUM ('actif', 'inactif', 'suspendu');

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TYPE public.belt_id AS ENUM ('blanche', 'jaune', 'orange', 'verte', 'bleue', 'rouge', '1dan', '2dan', '3dan', '4dan', '5dan', '6dan');

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TYPE public.comp_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse');

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TYPE public.comp_status AS ENUM ('à venir', 'en cours', 'terminée');

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TYPE public.entity_status AS ENUM ('actif', 'inactif', 'suspendu');

-- Source : 20260412060000_competition_management_suite.sql
CREATE TYPE public.bracket_type AS ENUM ('single_elimination', 'double_elimination', 'repechage', 'round_robin', 'pool_play');

-- Source : 20260412060000_competition_management_suite.sql
CREATE TYPE public.tatami_status AS ENUM ('idle', 'active', 'break', 'closed');

-- Source : 20260412060000_competition_management_suite.sql
CREATE TYPE public.weigh_in_status AS ENUM ('pending', 'passed', 'failed', 'absent');

-- Source : 20260609163000_tatami_match_scheduling.sql
CREATE TYPE public.slot_status AS ENUM ('scheduled', 'in_progress', 'completed', 'cancelled');

-- Source : 20260406144357_tkd_auth_federation_roles.sql
CREATE TABLE public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  tkd_code TEXT UNIQUE,
  role public.federation_role DEFAULT 'athlete'::public.federation_role,
  ligue_id TEXT,
  club_id TEXT,
  avatar_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Adaptation de fixture : valeurs géographiques neutres, sans donnée métier.
-- Source : 20260407071407_tkd_federation_data.sql
CREATE TABLE public.ligues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  region TEXT NOT NULL DEFAULT '',
  federation TEXT NOT NULL DEFAULT '',
  pays TEXT NOT NULL DEFAULT '',
  status public.entity_status DEFAULT 'actif'::public.entity_status,
  clubs_count INTEGER DEFAULT 0,
  members_count INTEGER DEFAULT 0,
  president TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Adaptation de fixture : valeurs géographiques neutres, sans donnée métier.
-- Source : 20260407071407_tkd_federation_data.sql
CREATE TABLE public.clubs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  ligue_id UUID REFERENCES public.ligues(id) ON DELETE SET NULL,
  ligue_name TEXT NOT NULL DEFAULT '',
  federation TEXT NOT NULL DEFAULT '',
  pays TEXT NOT NULL DEFAULT '',
  status public.entity_status DEFAULT 'actif'::public.entity_status,
  members_count INTEGER DEFAULT 0,
  athletes_count INTEGER DEFAULT 0,
  coaches_count INTEGER DEFAULT 0,
  arbitres_count INTEGER DEFAULT 0,
  president TEXT NOT NULL DEFAULT '',
  founded TEXT DEFAULT '',
  disciplines TEXT[] DEFAULT ARRAY[]::TEXT[],
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  address TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260419200000_belt_color_management.sql
CREATE TABLE public.belt_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  belt_id TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'couleur', -- 'couleur' | 'noire'
  display_order INTEGER NOT NULL DEFAULT 0,
  hex_color TEXT NOT NULL DEFAULT '#FFFFFF',
  text_hex TEXT NOT NULL DEFAULT '#1e293b',
  border_hex TEXT NOT NULL DEFAULT '#cbd5e1',
  dan_level INTEGER DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TABLE public.athletes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  license_no TEXT NOT NULL UNIQUE,
  club TEXT NOT NULL DEFAULT '',
  ligue TEXT NOT NULL DEFAULT '',
  belt public.belt_id DEFAULT 'blanche'::public.belt_id,
  status public.athlete_status DEFAULT 'actif'::public.athlete_status,
  age INTEGER DEFAULT 0,
  gender TEXT DEFAULT 'H',
  coach TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  join_date TEXT DEFAULT '',
  weight TEXT DEFAULT '',
  category TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260407071407_tkd_federation_data.sql
CREATE TABLE public.competitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  comp_type public.comp_type DEFAULT 'Kyorugi'::public.comp_type,
  status public.comp_status DEFAULT 'à venir'::public.comp_status,
  date_start TEXT DEFAULT '',
  date_end TEXT DEFAULT '',
  date_display TEXT DEFAULT '',
  location TEXT DEFAULT '',
  venue TEXT DEFAULT '',
  city TEXT DEFAULT '',
  capacity INTEGER DEFAULT 0,
  participants INTEGER DEFAULT 0,
  organizer TEXT DEFAULT '',
  organizer_level TEXT DEFAULT 'Fédération',
  level TEXT DEFAULT 'Régional',
  categories TEXT[] DEFAULT ARRAY[]::TEXT[],
  registration_deadline TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20261225_wt_competition_rule_profiles.sql
CREATE TABLE public.competition_rule_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  discipline text NOT NULL CHECK (discipline IN ('Kyorugi', 'Poomsae')),
  version text NOT NULL CHECK (btrim(version) <> ''),
  effective_on date NOT NULL,
  source_url text NOT NULL CHECK (source_url ~ '^https://'),
  amendment_url text NOT NULL CHECK (amendment_url ~ '^https://'),
  rules jsonb NOT NULL CHECK (jsonb_typeof(rules) = 'object'),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'superseded')),
  last_checked_at timestamptz,
  checked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (discipline, version)
);

-- Source : 20261106200000_competition_category_definitions_templates.sql
CREATE TABLE public.category_template_sets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_official BOOLEAN NOT NULL DEFAULT false,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_by  UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20261106200000_competition_category_definitions_templates.sql
CREATE TABLE public.category_template_set_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id           UUID NOT NULL REFERENCES public.category_template_sets(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  discipline       TEXT NOT NULL DEFAULT 'Kyorugi'
                   CHECK (discipline IN ('Kyorugi', 'Poomsae', 'Casse')),
  gender           TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  age_group        TEXT NOT NULL DEFAULT 'Senior',
  weight_min       NUMERIC NOT NULL DEFAULT 0,
  weight_max       NUMERIC NOT NULL DEFAULT 999,
  weight_label     TEXT NOT NULL DEFAULT '',
  max_participants INTEGER NOT NULL DEFAULT 32 CHECK (max_participants >= 2),
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260413100000_competition_design_categories_rules.sql
CREATE TABLE public.competition_categories (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  comp_type         TEXT NOT NULL DEFAULT 'Kyorugi',
  gender            TEXT NOT NULL DEFAULT 'H' CHECK (gender = ANY (ARRAY['H','F','Mixte'])),
  age_group         TEXT NOT NULL DEFAULT 'Senior',
  weight_min        NUMERIC NOT NULL DEFAULT 0,
  weight_max        NUMERIC NOT NULL DEFAULT 999,
  weight_label      TEXT NOT NULL DEFAULT '',
  max_participants  INTEGER NOT NULL DEFAULT 32,
  bracket_type      TEXT NOT NULL DEFAULT 'single_elimination',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  sort_order        INTEGER NOT NULL DEFAULT 0,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260412060000_competition_management_suite.sql
CREATE TABLE public.competition_brackets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_name TEXT NOT NULL,
  bracket_type public.bracket_type DEFAULT 'single_elimination',
  bracket_data JSONB,
  participants_count INTEGER DEFAULT 0,
  is_generated BOOLEAN DEFAULT false,
  generated_at TIMESTAMPTZ,
  generated_by UUID,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260412060000_competition_management_suite.sql
CREATE TABLE public.athlete_weigh_ins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  athlete_id UUID,
  license_no TEXT,
  athlete_name TEXT NOT NULL,
  club TEXT,
  declared_weight NUMERIC(5,2),
  measured_weight NUMERIC(5,2),
  category_name TEXT,
  category_confirmed BOOLEAN DEFAULT false,
  weigh_in_status public.weigh_in_status DEFAULT 'pending',
  weigh_in_time TIMESTAMPTZ,
  official_id UUID,
  official_name TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260412060000_competition_management_suite.sql
CREATE TABLE public.tatami_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_number INTEGER NOT NULL,
  tatami_name TEXT,
  tatami_status public.tatami_status DEFAULT 'idle',
  current_match_id UUID,
  red_athlete TEXT,
  red_club TEXT,
  red_score INTEGER DEFAULT 0,
  red_gam_jeom INTEGER DEFAULT 0,
  blue_athlete TEXT,
  blue_club TEXT,
  blue_score INTEGER DEFAULT 0,
  blue_gam_jeom INTEGER DEFAULT 0,
  round_number INTEGER DEFAULT 1,
  time_remaining_secs INTEGER DEFAULT 120,
  is_running BOOLEAN DEFAULT false,
  category_name TEXT,
  round_name TEXT,
  referee_name TEXT,
  updated_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260609163000_tatami_match_scheduling.sql
CREATE TABLE public.tatami_match_slots (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  bracket_id        UUID REFERENCES public.competition_brackets(id) ON DELETE SET NULL,
  category_name     TEXT NOT NULL DEFAULT '',
  match_id          TEXT NOT NULL DEFAULT '',
  red_athlete       TEXT NOT NULL DEFAULT '',
  blue_athlete      TEXT NOT NULL DEFAULT '',
  round_name        TEXT NOT NULL DEFAULT '',
  tatami_number     INTEGER NOT NULL,
  scheduled_time    TIMESTAMPTZ NOT NULL,
  duration_minutes  INTEGER NOT NULL DEFAULT 10,
  slot_status       public.slot_status NOT NULL DEFAULT 'scheduled'::public.slot_status,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Source : 20260408150000_athlete_performance_dashboard.sql
CREATE TABLE public.athlete_competition_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id      UUID NOT NULL REFERENCES public.athletes(id) ON DELETE CASCADE,
  competition_id  UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  competition_name TEXT NOT NULL DEFAULT '',
  competition_type TEXT DEFAULT 'Kyorugi',
  competition_date TEXT DEFAULT '',
  location        TEXT DEFAULT '',
  category        TEXT DEFAULT '',
  result          TEXT DEFAULT '',
  rank_position   INTEGER,
  notes           TEXT,
  created_at      TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260411160000_kyorugi_landing_admin.sql
CREATE TABLE public.kyorugi_registrations (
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

-- Source : 20260629093000_competition_workflow_states.sql
CREATE TABLE public.competition_workflow_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  current_step text NOT NULL DEFAULT 'enrollment'
    CHECK (current_step IN ('enrollment', 'validation', 'draws', 'tatami', 'scoring', 'results')),
  completed_steps text[] NOT NULL DEFAULT '{}',
  enrollment_count integer NOT NULL DEFAULT 0,
  validated_count integer NOT NULL DEFAULT 0,
  draws_published_count integer NOT NULL DEFAULT 0,
  tatami_slots_count integer NOT NULL DEFAULT 0,
  matches_completed_count integer NOT NULL DEFAULT 0,
  results_published boolean NOT NULL DEFAULT false,
  notifications_sent_at timestamptz,
  last_transition_at timestamptz DEFAULT now(),
  last_transition_by uuid REFERENCES auth.users(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id)
);

-- Ajouts sélectionnés (proposition partielle, pas de replay historique).
-- 20260407090000, 20260411200000, 20260811390000, 20260811400000
ALTER TABLE public.user_profiles
  ADD COLUMN is_admin BOOLEAN DEFAULT false,
  ADD COLUMN is_super_admin BOOLEAN DEFAULT false,
  ADD COLUMN account_locked BOOLEAN DEFAULT false,
  ADD COLUMN profile_completed_at TIMESTAMPTZ;
-- 20261106160000, 20260728140000
ALTER TABLE public.athletes
  ADD COLUMN club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  ADD COLUMN date_of_birth DATE,
  ADD COLUMN deactivated_at TIMESTAMPTZ,
  ADD COLUMN deactivated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN belt_id UUID REFERENCES public.belt_config(id) ON DELETE SET NULL,
  ADD COLUMN emergency_contact TEXT;
-- 20260509213000, 20260727200000, 20260415220000, 20260811290000
ALTER TABLE public.competitions
  ADD COLUMN published BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN athlete_limit INTEGER,
  ADD COLUMN published_at TIMESTAMPTZ,
  ADD COLUMN published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN staging_status TEXT DEFAULT 'draft' CHECK (staging_status IN ('draft','configured','staged','open','locked')),
  ADD COLUMN tatami_count INTEGER DEFAULT 0,
  ADD COLUMN bracket_rules JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN tatami_configs JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN entry_fee NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN registration_open_at TIMESTAMPTZ,
  ADD COLUMN registration_close_at TIMESTAMPTZ,
  ADD COLUMN is_archived BOOLEAN DEFAULT false,
  ADD COLUMN archived_at TIMESTAMPTZ,
  ADD COLUMN archived_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;
-- 20261225_wt_competition_rule_profiles.sql
ALTER TABLE public.competitions
  ADD COLUMN rule_source text NOT NULL DEFAULT 'local' CHECK (rule_source IN ('wt','local')),
  ADD COLUMN kyorugi_match_format text NOT NULL DEFAULT 'standard' CHECK (kyorugi_match_format IN ('standard','best_of_three')),
  ADD COLUMN rule_profile_id uuid REFERENCES public.competition_rule_profiles(id) ON DELETE RESTRICT,
  ADD COLUMN rule_profile_version text;
-- 20260415220000, 20261106200000
ALTER TABLE public.competition_categories
  ADD COLUMN current_participants INTEGER DEFAULT 0,
  ADD COLUMN weight_class TEXT,
  ADD COLUMN template_set_id UUID REFERENCES public.category_template_sets(id) ON DELETE SET NULL,
  ADD COLUMN template_item_id UUID REFERENCES public.category_template_set_items(id) ON DELETE SET NULL;
-- 20260614200000 : approval_request_id reporté (collision approval_status).
ALTER TABLE public.competition_brackets
  ADD COLUMN publication_status TEXT DEFAULT 'draft' CHECK (publication_status IN ('draft','submitted','approved','published','rejected')),
  ADD COLUMN published_at TIMESTAMPTZ,
  ADD COLUMN published_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;
-- 20260806150000 + 20261223_tatami_call_confirmation_development.sql
ALTER TABLE public.tatami_match_slots
  ADD COLUMN recovery_interval_minutes INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN round_number INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN auto_distributed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN called_at TIMESTAMPTZ;
-- 20260727210000, 20260806110000, 20260811300000, 20260812140000
ALTER TABLE public.athlete_competition_entries
  ADD COLUMN weight_category TEXT,
  ADD COLUMN entry_status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN entry_fee NUMERIC DEFAULT 0,
  ADD COLUMN licence_valid BOOLEAN DEFAULT false,
  ADD COLUMN category_id UUID REFERENCES public.competition_categories(id) ON DELETE SET NULL,
  ADD COLUMN category_name TEXT,
  ADD COLUMN submitted_by_role TEXT DEFAULT 'athlete',
  ADD COLUMN submitted_by_user_id UUID,
  ADD COLUMN belt_verified BOOLEAN DEFAULT false,
  ADD COLUMN fee_confirmed BOOLEAN DEFAULT false,
  ADD COLUMN admin_approval_status TEXT DEFAULT 'pending',
  ADD COLUMN discipline TEXT DEFAULT 'Kyorugi',
  ADD COLUMN weigh_in_status TEXT DEFAULT 'not_required'
    CHECK (weigh_in_status IN ('not_required','pending','passed','failed','absent')),
  ADD COLUMN weigh_in_id UUID REFERENCES public.athlete_weigh_ins(id) ON DELETE SET NULL,
  ADD COLUMN weigh_in_measured_weight NUMERIC(5,2),
  ADD COLUMN weigh_in_declared_weight NUMERIC(5,2),
  ADD COLUMN weigh_in_category_confirmed TEXT,
  ADD COLUMN weigh_in_at TIMESTAMPTZ;
-- 20260609171500
ALTER TABLE public.kyorugi_registrations
  ADD COLUMN attendance_status TEXT DEFAULT 'absent' CHECK (attendance_status IN ('present','absent','disqualified')),
  ADD COLUMN attendance_checked_at TIMESTAMPTZ,
  ADD COLUMN attendance_checked_by UUID;
-- Indexes sélectionnés pour les accès du cycle, sans nouvelle contrainte métier.
CREATE INDEX fixture_clubs_ligue ON public.clubs(ligue_id);
CREATE INDEX fixture_athletes_club ON public.athletes(club_id);
CREATE INDEX fixture_athletes_user ON public.athletes(user_id);
CREATE INDEX fixture_categories_competition ON public.competition_categories(competition_id);
CREATE INDEX fixture_brackets_competition ON public.competition_brackets(competition_id);
CREATE INDEX fixture_weigh_ins_competition ON public.athlete_weigh_ins(competition_id);
CREATE INDEX fixture_sessions_competition ON public.tatami_sessions(competition_id);
CREATE INDEX fixture_slots_competition ON public.tatami_match_slots(competition_id);
CREATE INDEX fixture_slots_bracket ON public.tatami_match_slots(bracket_id);
CREATE INDEX fixture_entries_competition ON public.athlete_competition_entries(competition_id);
CREATE INDEX fixture_entries_athlete ON public.athlete_competition_entries(athlete_id);
CREATE INDEX fixture_kyorugi_competition ON public.kyorugi_registrations(competition_id);
CREATE INDEX fixture_kyorugi_club ON public.kyorugi_registrations(club_id);
-- Fail closed : aucune politique historique importée, aucun accès client.
-- FORCE RLS + retrait explicite de tous les privilèges sur les objets créés.


ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_profiles FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.ligues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ligues FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ligues FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.clubs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clubs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.clubs FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.belt_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.belt_config FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.belt_config FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.athletes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athletes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.athletes FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competitions FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competition_rule_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_rule_profiles FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_rule_profiles FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.category_template_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_template_sets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.category_template_sets FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.category_template_set_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_template_set_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.category_template_set_items FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competition_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_categories FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_categories FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competition_brackets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_brackets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_brackets FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.athlete_weigh_ins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_weigh_ins FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.athlete_weigh_ins FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.tatami_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tatami_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tatami_sessions FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.tatami_match_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tatami_match_slots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tatami_match_slots FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.athlete_competition_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_competition_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.athlete_competition_entries FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.kyorugi_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyorugi_registrations FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competition_workflow_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_workflow_states FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_workflow_states FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
