-- PHASE 19 : EXTENSION DE FIXTURE POSTGRESQL LOCALE, NON DÉPLOYABLE.
-- Ne jamais appliquer à Supabase. Reconstruit exclusivement depuis le dépôt.
-- Aucun replay des migrations historiques; aucun seed réel ni RPC historique.
BEGIN;
DO $guard$
DECLARE t text; n bigint;
BEGIN
  IF current_database() <> 'tkd365_phase18_fixture'
    OR current_user <> 'fixture_admin'
    OR current_setting('tkd365.phase19_fixture', true) IS DISTINCT FROM 'local-disposable'
    OR inet_server_addr() IS NOT NULL
    OR (SELECT count(*) FROM pg_tables WHERE schemaname='public') <> 17
    OR to_regclass('public.user_profiles') IS NULL
    OR to_regclass('public.competition_workflow_states') IS NULL
    OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
      WHERE ns.nspname='public' AND c.relkind IN ('r','p')
      AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
    OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public')
    OR EXISTS (SELECT 1 FROM auth.users)
  THEN RAISE EXCEPTION 'phase19 requires the empty isolated phase18 fixture'; END IF;
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'phase19 requires empty baseline'; END IF;
  END LOOP;
END;
$guard$;

-- Source : 20260412060000_competition_management_suite.sql
CREATE TYPE public.pss_source AS ENUM ('daedo', 'kpnp', 'manual');

-- Source : 20260408070000_tkd_events.sql
CREATE TYPE public.tkd_event_type AS ENUM ('Kyorugi', 'Poomsae', 'Casse');

-- Source : 20260408070000_tkd_events.sql
CREATE TYPE public.tkd_event_status AS ENUM ('brouillon', 'publié', 'en cours', 'terminé', 'annulé');

-- Source : 20260408070000_tkd_events.sql
CREATE TYPE public.tkd_event_level AS ENUM ('Local', 'Régional', 'National', 'International');

-- Source : 20260408160000_event_registrations.sql
CREATE TYPE public.registration_status AS ENUM ('pending', 'approved', 'rejected', 'waitlisted');

-- Source : 20260408160000_event_registrations.sql
CREATE TYPE public.registrant_type AS ENUM ('athlete', 'club', 'team');

-- Source : 20260414190000_public_registration_portal.sql
CREATE TYPE public.public_reg_role AS ENUM ('athlete', 'coach');

-- Source : 20260414190000_public_registration_portal.sql
CREATE TYPE public.public_reg_status AS ENUM ('pending', 'approved', 'rejected', 'contacted');

-- Source : 20260408180000_participation_fees.sql
CREATE TYPE public.fee_payment_status AS ENUM ('en_attente', 'payé', 'exonéré', 'annulé');

-- Source : 20260408180000_participation_fees.sql
CREATE TYPE public.fee_type AS ENUM ('inscription_evenement', 'licence', 'affiliation_club', 'autre');

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TYPE public.payment_method_type AS ENUM ('cash', 'mobile_money', 'bank_transfer', 'cheque', 'other');

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TYPE public.verification_status AS ENUM ('pending', 'verified', 'rejected', 'override');

-- Source : 20260408041155_grade_passages.sql
CREATE TYPE public.exam_result AS ENUM ('reçu', 'ajourné', 'en attente');

-- Source : 20260408041155_grade_passages.sql
CREATE TYPE public.belt_category AS ENUM ('couleur', 'noire');

-- Source : 20260408041155_grade_passages.sql
CREATE TYPE public.grade_approval_status AS ENUM ('approuvé', 'en révision', 'rejeté', 'soumis');

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TYPE public.bracket_approval_status AS ENUM ('pending', 'under_review', 'approved', 'rejected', 'disputed');

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TYPE public.vote_decision AS ENUM ('approve', 'reject', 'abstain');

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TYPE public.dispute_status AS ENUM ('open', 'investigating', 'resolved_upheld', 'resolved_dismissed');

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TYPE public.dispute_type AS ENUM ('score_error', 'wrong_winner', 'rule_violation', 'technical_issue', 'other');

-- Source : 20260408070000_tkd_events.sql
CREATE TABLE public.tkd_events (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                 TEXT NOT NULL,
  event_type            public.tkd_event_type NOT NULL DEFAULT 'Kyorugi',
  event_status          public.tkd_event_status NOT NULL DEFAULT 'brouillon',
  event_level           public.tkd_event_level NOT NULL DEFAULT 'Régional',
  description           TEXT,
  date_start            DATE NOT NULL,
  date_end              DATE,
  time_start            TIME,
  time_end              TIME,
  registration_deadline DATE,
  venue                 TEXT,
  city                  TEXT,
  address               TEXT,
  organizer             TEXT,
  organizer_level       TEXT DEFAULT 'Fédération',
  participant_limit     INTEGER DEFAULT 0,
  participants_count    INTEGER DEFAULT 0,
  categories            TEXT[] DEFAULT ARRAY[]::TEXT[],
  contact_email         TEXT,
  contact_phone         TEXT,
  notes                 TEXT,
  created_by            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260408160000_event_registrations.sql
CREATE TABLE public.event_registrations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id            UUID NOT NULL REFERENCES public.tkd_events(id) ON DELETE CASCADE,
  registrant_type     public.registrant_type NOT NULL DEFAULT 'athlete',
  -- Registrant info (public submission — may or may not be linked to a user)
  user_id             UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  full_name           TEXT NOT NULL,
  email               TEXT NOT NULL,
  phone               TEXT,
  club_name           TEXT,
  license_number      TEXT,
  belt_grade          TEXT,
  weight_category     TEXT,
  age_category        TEXT,
  gender              TEXT,
  -- Club-specific fields
  club_representative TEXT,
  num_athletes        INTEGER DEFAULT 1,
  athlete_names       TEXT[],
  -- Registration metadata
  registration_status public.registration_status NOT NULL DEFAULT 'pending',
  notes               TEXT,
  submitted_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  reviewed_at         TIMESTAMPTZ,
  reviewed_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260414190000_public_registration_portal.sql
CREATE TABLE public.public_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.public_reg_role NOT NULL DEFAULT 'athlete'::public.public_reg_role,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  date_of_birth DATE,
  gender TEXT,
  belt_grade TEXT,
  club_id UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  club_name_manual TEXT,
  license_no TEXT,
  notes TEXT,
  registration_status public.public_reg_status DEFAULT 'pending'::public.public_reg_status,
  user_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260408180000_participation_fees.sql
CREATE TABLE public.participation_fees (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id          UUID REFERENCES public.tkd_events(id) ON DELETE SET NULL,
  athlete_id        UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  user_id           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  club_id           UUID REFERENCES public.clubs(id) ON DELETE SET NULL,
  fee_type          public.fee_type NOT NULL DEFAULT 'inscription_evenement',
  label             TEXT NOT NULL,
  amount_due        NUMERIC(10, 2) NOT NULL DEFAULT 0,
  amount_paid       NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_status    public.fee_payment_status NOT NULL DEFAULT 'en_attente',
  due_date          DATE,
  paid_date         DATE,
  payment_method    TEXT,
  receipt_number    TEXT,
  notes             TEXT,
  created_by        UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TABLE public.payment_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participation_fee_id UUID REFERENCES public.participation_fees(id) ON DELETE SET NULL,
    athlete_id UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
    competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
    verifier_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    payment_method public.payment_method_type NOT NULL DEFAULT 'cash',
    amount_declared NUMERIC(10,2) NOT NULL DEFAULT 0,
    amount_verified NUMERIC(10,2),
    currency TEXT NOT NULL,
    reference_number TEXT,
    payer_name TEXT,
    payer_phone TEXT,
    verification_status public.verification_status NOT NULL DEFAULT 'pending',
    verification_notes TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TABLE public.payment_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    verification_id UUID REFERENCES public.payment_verifications(id) ON DELETE CASCADE,
    uploader_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    mime_type TEXT,
    storage_bucket TEXT NOT NULL DEFAULT 'federation-documents',
    uploaded_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TABLE public.payment_status_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    participation_fee_id UUID REFERENCES public.participation_fees(id) ON DELETE SET NULL,
    verification_id UUID REFERENCES public.payment_verifications(id) ON DELETE SET NULL,
    overridden_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    previous_status TEXT NOT NULL,
    new_status TEXT NOT NULL,
    override_reason TEXT NOT NULL,
    override_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260509120000_federation_payment_admin.sql
CREATE TABLE public.payment_admin_audit_trail (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
    action_type TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    previous_value JSONB,
    new_value JSONB,
    ip_address TEXT,
    user_agent TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260811150000_poomsae_competition_workflow.sql
CREATE TABLE public.poomsae_registrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name             text NOT NULL DEFAULT '',
  registrant_type       text NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual', 'pair', 'team')),
  athlete_name          text NOT NULL DEFAULT '',
  athlete_license       text DEFAULT '',
  athlete_dob           date DEFAULT NULL,
  athlete_gender        text NOT NULL DEFAULT 'H' CHECK (athlete_gender IN ('H', 'F')),
  belt_grade            text DEFAULT '',
  age_category          text DEFAULT '',
  poomsae_pattern       text DEFAULT '',
  id_photo_url          text DEFAULT NULL,
  coach1_name           text DEFAULT '',
  coach1_license        text DEFAULT '',
  coach2_name           text DEFAULT '',
  coach2_license        text DEFAULT '',
  team_name             text DEFAULT '',
  team_members          jsonb DEFAULT '[]'::jsonb,
  pair_partner_name     text DEFAULT '',
  pair_partner_license  text DEFAULT '',
  registration_status   text NOT NULL DEFAULT 'pending' CHECK (registration_status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  payment_status        text NOT NULL DEFAULT 'en_attente' CHECK (payment_status IN ('en_attente', 'payé', 'exonéré', 'remboursé')),
  notes                 text DEFAULT '',
  submitted_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at           timestamptz DEFAULT NULL,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Source : 20260411180000_poomsae_id_photo_storage.sql
CREATE TABLE public.poomsae_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  round_number INTEGER DEFAULT 1,
  score_accuracy NUMERIC(5,2) DEFAULT 0,
  score_presentation NUMERIC(5,2) DEFAULT 0,
  score_total NUMERIC(5,2) GENERATED ALWAYS AS (score_accuracy + score_presentation) STORED,
  deductions NUMERIC(5,2) DEFAULT 0,
  final_score NUMERIC(5,2),
  rank_position INTEGER,
  judge_notes TEXT,
  recorded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260811150000_poomsae_competition_workflow.sql
CREATE TABLE public.poomsae_judge_scores (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id     uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  round_number        integer NOT NULL DEFAULT 1,
  round_label         text NOT NULL DEFAULT 'Préliminaires',
  judge_number        integer NOT NULL DEFAULT 1,  -- 1..5 judges
  judge_name          text DEFAULT '',
  score_accuracy      numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_accuracy >= 0 AND score_accuracy <= 10),
  score_presentation  numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_presentation >= 0 AND score_presentation <= 10),
  deductions          numeric(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  judge_notes         text DEFAULT '',
  is_locked           boolean NOT NULL DEFAULT false,
  entered_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  entered_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now(),
  UNIQUE (registration_id, round_number, judge_number)
);

-- Source : 20260811150000_poomsae_competition_workflow.sql
CREATE TABLE public.poomsae_round_aggregates (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id       uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  round_number          integer NOT NULL DEFAULT 1,
  round_label           text NOT NULL DEFAULT 'Préliminaires',
  judges_count          integer NOT NULL DEFAULT 0,
  raw_accuracy_sum      numeric(7,2) NOT NULL DEFAULT 0,
  raw_presentation_sum  numeric(7,2) NOT NULL DEFAULT 0,
  deductions_sum        numeric(7,2) NOT NULL DEFAULT 0,
  -- After dropping highest + lowest (WT standard for 5 judges)
  trimmed_accuracy      numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_presentation  numeric(7,2) NOT NULL DEFAULT 0,
  round_total           numeric(7,2) NOT NULL DEFAULT 0,
  is_finalized          boolean NOT NULL DEFAULT false,
  computed_at           timestamptz DEFAULT now(),
  UNIQUE (registration_id, round_number)
);

-- Source : 20260811150000_poomsae_competition_workflow.sql
CREATE TABLE public.poomsae_final_results (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id         uuid REFERENCES public.poomsae_registrations(id) ON DELETE CASCADE,
  category_name           text NOT NULL DEFAULT '',
  registrant_type         text NOT NULL DEFAULT 'individual',
  athlete_name            text NOT NULL DEFAULT '',
  athlete_club            text DEFAULT '',
  belt_grade              text DEFAULT '',
  age_category            text DEFAULT '',
  poomsae_pattern         text DEFAULT '',
  prelim_score            numeric(7,2) DEFAULT NULL,
  semifinal_score         numeric(7,2) DEFAULT NULL,
  final_score             numeric(7,2) DEFAULT NULL,
  total_score             numeric(7,2) NOT NULL DEFAULT 0,
  deductions_total        numeric(7,2) NOT NULL DEFAULT 0,
  final_rank              integer DEFAULT NULL,
  medal                   text DEFAULT NULL CHECK (medal IN ('gold', 'silver', 'bronze')),
  ranking_points_awarded  integer NOT NULL DEFAULT 0,
  ranking_delta           integer NOT NULL DEFAULT 0,
  previous_rank           integer DEFAULT NULL,
  new_rank                integer DEFAULT NULL,
  notification_sent       boolean NOT NULL DEFAULT false,
  notes                   text DEFAULT '',
  published_at            timestamptz DEFAULT NULL,
  published_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at              timestamptz DEFAULT now(),
  updated_at              timestamptz DEFAULT now()
);

-- Source : 20260811220000_poomsae_casse_match_pairings.sql
CREATE TABLE public.poomsae_match_pairings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  -- Category dimensions
  belt_grade          text NOT NULL DEFAULT '',
  age_category        text NOT NULL DEFAULT '',
  registrant_type     text NOT NULL DEFAULT 'individual' CHECK (registrant_type IN ('individual', 'pair', 'team')),
  gender              text NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  -- Format
  format              text NOT NULL DEFAULT 'round_robin' CHECK (format IN ('round_robin', 'knockout', 'double_elimination')),
  round_number        integer NOT NULL DEFAULT 1,
  match_number        integer NOT NULL DEFAULT 1,
  -- Participants
  athlete1_name       text NOT NULL DEFAULT '',
  athlete1_license    text DEFAULT '',
  athlete1_club       text DEFAULT '',
  athlete2_name       text NOT NULL DEFAULT '',
  athlete2_license    text DEFAULT '',
  athlete2_club       text DEFAULT '',
  is_bye              boolean NOT NULL DEFAULT false,
  -- Scheduling
  tatami              text NOT NULL DEFAULT 'Tatami 1',
  time_slot           timestamptz DEFAULT NULL,
  duration_minutes    integer NOT NULL DEFAULT 3,
  -- Status & results
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         text DEFAULT '',
  score_athlete1      text DEFAULT '',
  score_athlete2      text DEFAULT '',
  notes               text DEFAULT '',
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

-- Source : 20261224_secure_poomsae_multi_judge_lifecycle.sql
CREATE TABLE public.poomsae_judge_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_label text NOT NULL CHECK (btrim(tatami_label) <> ''),
  judge_number integer NOT NULL,
  panel_size integer NOT NULL DEFAULT 5,
  judge_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT poomsae_judge_assignments_panel_and_number_check
    CHECK (panel_size IN (5, 7) AND judge_number BETWEEN 1 AND panel_size),
  CONSTRAINT poomsae_judge_assignments_slot_unique
    UNIQUE (competition_id, tatami_label, judge_number),
  CONSTRAINT poomsae_judge_assignments_user_unique
    UNIQUE (competition_id, tatami_label, judge_id)
);

-- Source : 20260811210000_kyorugi_match_pairings.sql
CREATE TABLE public.kyorugi_match_pairings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  weight_category     TEXT NOT NULL,
  age_category        TEXT NOT NULL,
  gender              TEXT NOT NULL CHECK (gender IN ('H', 'F', 'Mixte')),
  format              TEXT NOT NULL CHECK (format IN ('round_robin', 'knockout', 'double_elimination')),
  round_number        INTEGER NOT NULL DEFAULT 1,
  match_number        INTEGER NOT NULL DEFAULT 1,
  athlete1_name       TEXT NOT NULL,
  athlete1_license    TEXT,
  athlete1_club       TEXT,
  athlete2_name       TEXT,
  athlete2_license    TEXT,
  athlete2_club       TEXT,
  is_bye              BOOLEAN NOT NULL DEFAULT FALSE,
  tatami              TEXT,
  time_slot           TIMESTAMPTZ,
  duration_minutes    INTEGER DEFAULT 3,
  status              TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         TEXT,
  winner_license      TEXT,
  score_athlete1      TEXT,
  score_athlete2      TEXT,
  notes               TEXT,
  created_by          UUID REFERENCES auth.users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Source : 20261106180000_live_match_result_entry.sql
CREATE TABLE public.match_referee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pairing_id UUID NOT NULL REFERENCES public.kyorugi_match_pairings(id) ON DELETE CASCADE,
  referee_user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Source : 20260811190000_kyorugi_judge_scoring.sql
CREATE TABLE public.kyorugi_judge_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label TEXT NOT NULL DEFAULT '',
  judge_number INTEGER NOT NULL CHECK (judge_number BETWEEN 1 AND 5),
  judge_name TEXT NOT NULL DEFAULT '',
  score_points INTEGER NOT NULL DEFAULT 0 CHECK (score_points >= 0),
  score_ripostes INTEGER NOT NULL DEFAULT 0 CHECK (score_ripostes >= 0),
  deductions NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0),
  judge_notes TEXT NOT NULL DEFAULT '',
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  entered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id, round_number, judge_number)
);

-- Source : 20260811190000_kyorugi_judge_scoring.sql
CREATE TABLE public.kyorugi_round_aggregates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  round_number INTEGER NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label TEXT NOT NULL DEFAULT '',
  judges_count INTEGER NOT NULL DEFAULT 0,
  raw_points_sum INTEGER NOT NULL DEFAULT 0,
  raw_ripostes_sum INTEGER NOT NULL DEFAULT 0,
  deductions_sum NUMERIC(5,2) NOT NULL DEFAULT 0,
  trimmed_points INTEGER NOT NULL DEFAULT 0,
  trimmed_ripostes INTEGER NOT NULL DEFAULT 0,
  round_total NUMERIC(8,2) NOT NULL DEFAULT 0,
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id, round_number)
);

-- Source : 20260811200000_kyorugi_final_results_publisher.sql
CREATE TABLE public.kyorugi_final_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id UUID NOT NULL,
  category_name TEXT NOT NULL DEFAULT '',
  athlete_name TEXT NOT NULL DEFAULT '',
  athlete_club TEXT NOT NULL DEFAULT '',
  athlete_gender TEXT NOT NULL DEFAULT 'H',
  weight_category TEXT NOT NULL DEFAULT '',
  age_category TEXT NOT NULL DEFAULT '',
  belt_grade TEXT NOT NULL DEFAULT '',
  round1_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  round2_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  round3_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  total_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  final_rank INTEGER,
  medal TEXT CHECK (medal IN ('gold','silver','bronze')),
  ranking_points_awarded INTEGER NOT NULL DEFAULT 0,
  ranking_delta INTEGER NOT NULL DEFAULT 0,
  previous_rank INTEGER,
  new_rank INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (registration_id)
);

-- Source : 20260415200000_competition_final_results.sql
CREATE TABLE public.competition_final_results (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_name           TEXT NOT NULL,
  event_type              TEXT NOT NULL DEFAULT 'Kyorugi',
  athlete_id              UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name            TEXT NOT NULL,
  athlete_club            TEXT,
  final_rank              INTEGER NOT NULL,
  medal                   TEXT CHECK (medal IN ('gold', 'silver', 'bronze')),
  total_score             NUMERIC(8,2),
  ranking_points_awarded  INTEGER NOT NULL DEFAULT 0,
  ranking_delta           INTEGER NOT NULL DEFAULT 0,
  previous_rank           INTEGER,
  new_rank                INTEGER,
  notification_sent       BOOLEAN NOT NULL DEFAULT false,
  notes                   TEXT,
  created_by              UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Source : 20260812170000_federal_ranking_auto_update.sql
CREATE TABLE public.athlete_federal_rankings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id          UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name        TEXT NOT NULL,
  athlete_club        TEXT,
  total_points        INTEGER NOT NULL DEFAULT 0,
  kyorugi_points      INTEGER NOT NULL DEFAULT 0,
  poomsae_points      INTEGER NOT NULL DEFAULT 0,
  casse_points        INTEGER NOT NULL DEFAULT 0,
  gold_medals         INTEGER NOT NULL DEFAULT 0,
  silver_medals       INTEGER NOT NULL DEFAULT 0,
  bronze_medals       INTEGER NOT NULL DEFAULT 0,
  competitions_count  INTEGER NOT NULL DEFAULT 0,
  rank_position       INTEGER,
  rank_delta          INTEGER NOT NULL DEFAULT 0,
  last_competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  last_updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_athlete_federal_rankings_name UNIQUE (athlete_name)
);

-- Source : 20260806170000_federation_ranking_points_history.sql
CREATE TABLE public.federation_ranking_points_history (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  athlete_id            UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  athlete_club          TEXT,
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name      TEXT NOT NULL,
  competition_date      DATE,
  category_name         TEXT NOT NULL,
  category_difficulty   TEXT NOT NULL DEFAULT 'standard',
  final_rank            INTEGER NOT NULL,
  medal                 TEXT CHECK (medal = ANY (ARRAY['gold','silver','bronze'])),
  base_points           INTEGER NOT NULL DEFAULT 0,
  difficulty_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  computed_points       INTEGER NOT NULL DEFAULT 0,
  cumulative_points     INTEGER NOT NULL DEFAULT 0,
  rank_before           INTEGER,
  rank_after            INTEGER,
  rank_delta            INTEGER NOT NULL DEFAULT 0,
  snapshot_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Source : 20260412060000_competition_management_suite.sql
CREATE TABLE public.pss_data_feeds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  tatami_number INTEGER,
  match_id UUID,
  pss_source public.pss_source DEFAULT 'manual',
  raw_payload JSONB,
  red_score INTEGER DEFAULT 0,
  red_gam_jeom INTEGER DEFAULT 0,
  blue_score INTEGER DEFAULT 0,
  blue_gam_jeom INTEGER DEFAULT 0,
  time_remaining_secs INTEGER,
  round_number INTEGER DEFAULT 1,
  is_active BOOLEAN DEFAULT true,
  received_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Source : 20260408041155_grade_passages.sql
CREATE TABLE public.grade_passages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_name TEXT NOT NULL DEFAULT '',
  license_no TEXT NOT NULL DEFAULT '',
  club TEXT NOT NULL DEFAULT '',
  ligue TEXT NOT NULL DEFAULT '',
  current_belt public.belt_id DEFAULT 'blanche'::public.belt_id,
  target_belt public.belt_id DEFAULT 'jaune'::public.belt_id,
  belt_category public.belt_category DEFAULT 'couleur'::public.belt_category,
  exam_date TEXT NOT NULL DEFAULT '',
  exam_result public.exam_result DEFAULT 'en attente'::public.exam_result,
  approval_status public.grade_approval_status DEFAULT 'soumis'::public.grade_approval_status,
  coach TEXT NOT NULL DEFAULT '',
  age INTEGER DEFAULT 0,
  notes TEXT DEFAULT '',
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  rejected_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  rejected_at TIMESTAMPTZ,
  rejection_reason TEXT DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TABLE public.bracket_approval_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  competition_name TEXT NOT NULL,
  discipline TEXT NOT NULL CHECK (discipline IN ('kyorugi', 'poomsae', 'casse')),
  category TEXT NOT NULL,
  submitted_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  submitted_by_name TEXT NOT NULL DEFAULT '',
  approval_status public.bracket_approval_status DEFAULT 'pending'::public.bracket_approval_status,
  total_matches INTEGER DEFAULT 0,
  completed_matches INTEGER DEFAULT 0,
  bracket_data JSONB DEFAULT '{}',
  results_summary JSONB DEFAULT '{}',
  reviewer_notes TEXT,
  reviewed_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  reviewed_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TABLE public.bracket_approval_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.bracket_approval_requests(id) ON DELETE CASCADE,
  voter_id UUID REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  voter_name TEXT NOT NULL DEFAULT '',
  voter_role TEXT NOT NULL DEFAULT '',
  decision public.vote_decision NOT NULL,
  comment TEXT,
  voted_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(request_id, voter_id)
);

-- Source : 20260415120000_bracket_approval_gate.sql
CREATE TABLE public.bracket_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID REFERENCES public.bracket_approval_requests(id) ON DELETE CASCADE,
  match_id TEXT,
  match_description TEXT,
  dispute_type public.dispute_type NOT NULL DEFAULT 'other'::public.dispute_type,
  dispute_status public.dispute_status DEFAULT 'open'::public.dispute_status,
  raised_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  raised_by_name TEXT NOT NULL DEFAULT '',
  raised_by_role TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  evidence_notes TEXT,
  resolution_notes TEXT,
  resolved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  resolved_by_name TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Ajouts historiques sélectionnés. Les DDL complets des correctifs ne sont pas exécutés.
-- 20261225_independent_organizer_approval : aucun organisateur indépendant
-- ne reçoit implicitement de droits de juge ou club dans cette recette.
ALTER TABLE public.user_profiles
  ADD COLUMN is_independent_organizer boolean NOT NULL DEFAULT false,
  ADD COLUMN organizer_application_status text CHECK (organizer_application_status IN ('pending','approved','rejected'));
-- 20261214_scope_registration_payment_access
ALTER TABLE public.event_registrations
  ADD COLUMN club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT,
  ADD COLUMN club_link_verified_at timestamptz,
  ADD COLUMN club_link_verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.public_registrations
  ADD COLUMN club_link_verified_at timestamptz,
  ADD COLUMN club_link_verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
-- 20260620110000, 20260628220000, 20260412080000
ALTER TABLE public.participation_fees
  ADD COLUMN mobile_money_operator text,
  ADD COLUMN mobile_money_phone text,
  ADD COLUMN mobile_money_transaction_code text,
  ADD COLUMN validated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN validated_at timestamptz,
  ADD COLUMN payment_link text,
  ADD COLUMN rejection_reason text;
-- 20260609171500, 20260609170200
ALTER TABLE public.poomsae_registrations
  ADD COLUMN attendance_status text DEFAULT 'absent' CHECK (attendance_status IN ('present','absent','disqualified')),
  ADD COLUMN attendance_checked_at timestamptz,
  ADD COLUMN attendance_checked_by uuid,
  ADD COLUMN rejection_reason text;
-- 20260811230000
ALTER TABLE public.poomsae_judge_scores
  ADD COLUMN difficulty_level numeric(5,2) NOT NULL DEFAULT 0 CHECK (difficulty_level BETWEEN 0 AND 10),
  ADD COLUMN technique_quality numeric(5,2) NOT NULL DEFAULT 0 CHECK (technique_quality BETWEEN 0 AND 10);
ALTER TABLE public.poomsae_round_aggregates
  ADD COLUMN raw_difficulty_sum numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN raw_technique_sum numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN trimmed_difficulty numeric(7,2) NOT NULL DEFAULT 0,
  ADD COLUMN trimmed_technique numeric(7,2) NOT NULL DEFAULT 0;
-- 20260813160000, 20261224_secure_poomsae_multi_judge_lifecycle
ALTER TABLE public.poomsae_match_pairings
  ADD COLUMN performance_type text NOT NULL DEFAULT 'solo' CHECK (performance_type IN ('solo','paire','equipe')),
  ADD COLUMN bracket_side text CHECK (bracket_side IN ('winners','losers','grand_final')),
  ADD COLUMN athlete1_registration_id uuid REFERENCES public.poomsae_registrations(id) ON DELETE SET NULL,
  ADD COLUMN athlete2_registration_id uuid REFERENCES public.poomsae_registrations(id) ON DELETE SET NULL;
-- 20260813150000, 20261106180000
ALTER TABLE public.kyorugi_match_pairings
  ADD COLUMN bracket_side text CHECK (bracket_side IN ('winners','losers','grand_final')),
  ADD COLUMN match_duration_seconds integer,
  ADD COLUMN recorded_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN recorded_at timestamptz;
-- 20260614200000: maintenant possible grâce aux deux enums distinctes.
ALTER TABLE public.competition_brackets
  ADD COLUMN approval_request_id uuid REFERENCES public.bracket_approval_requests(id) ON DELETE SET NULL;
-- 20261223_fix_federal_ranking_snapshot_registration_ids
ALTER TABLE public.federation_ranking_points_history
  ADD COLUMN discipline text,
  ADD COLUMN source_result_id uuid;
CREATE UNIQUE INDEX fixture19_result_snapshot_unique
  ON public.federation_ranking_points_history(competition_id,discipline,source_result_id)
  WHERE source_result_id IS NOT NULL;

-- Renforcement candidat : une inscription Poomsae ne peut être associée à
-- une autre compétition, même via une saisie directe par l'administrateur.
-- Pour les identifiants Kyorugi ambigus, aucune FK non attestée n'est imposée.
ALTER TABLE public.poomsae_registrations
  ADD CONSTRAINT fixture19_poomsae_scope_unique UNIQUE (id,competition_id);
ALTER TABLE public.poomsae_scores
  ADD CONSTRAINT fixture19_score_scope_fk FOREIGN KEY (registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id) ON DELETE CASCADE,
  ADD CONSTRAINT fixture19_score_scope_present CHECK (registration_id IS NULL OR competition_id IS NOT NULL);
ALTER TABLE public.poomsae_judge_scores
  ADD CONSTRAINT fixture19_judge_score_scope_fk FOREIGN KEY (registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id) ON DELETE CASCADE,
  ADD CONSTRAINT fixture19_judge_score_scope_present CHECK (registration_id IS NULL OR competition_id IS NOT NULL),
  ADD CONSTRAINT fixture19_judge_number CHECK (judge_number BETWEEN 1 AND 7);
ALTER TABLE public.poomsae_round_aggregates
  ADD CONSTRAINT fixture19_aggregate_scope_fk FOREIGN KEY (registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id) ON DELETE CASCADE,
  ADD CONSTRAINT fixture19_aggregate_scope_present CHECK (registration_id IS NULL OR competition_id IS NOT NULL);
ALTER TABLE public.poomsae_final_results
  ADD CONSTRAINT fixture19_final_scope_fk FOREIGN KEY (registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id) ON DELETE CASCADE,
  ADD CONSTRAINT fixture19_final_scope_present CHECK (registration_id IS NULL OR competition_id IS NOT NULL);
ALTER TABLE public.poomsae_match_pairings
  ADD CONSTRAINT fixture19_pairing_first_scope_fk FOREIGN KEY (athlete1_registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id),
  ADD CONSTRAINT fixture19_pairing_second_scope_fk FOREIGN KEY (athlete2_registration_id,competition_id)
  REFERENCES public.poomsae_registrations(id,competition_id),
  ADD CONSTRAINT fixture19_pairing_scope_present CHECK
    ((athlete1_registration_id IS NULL AND athlete2_registration_id IS NULL) OR competition_id IS NOT NULL);

CREATE INDEX fixture19_fees_club_athlete ON public.participation_fees(club_id,athlete_id);
CREATE INDEX fixture19_events_club ON public.event_registrations(club_id,event_id);
CREATE INDEX fixture19_poomsae_assignment_actor ON public.poomsae_judge_assignments(judge_id,competition_id,tatami_label);
CREATE INDEX fixture19_poomsae_pairing_scope ON public.poomsae_match_pairings(competition_id,tatami);
CREATE INDEX fixture19_match_assignment_actor ON public.match_referee_assignments(referee_user_id,pairing_id);
-- Refus systématique avant de tester un sous-ensemble de lectures ciblées.


ALTER TABLE public.tkd_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tkd_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tkd_events FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.event_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.event_registrations FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.public_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.public_registrations FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.participation_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participation_fees FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.participation_fees FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_verifications FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_receipts FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.payment_status_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_status_overrides FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_status_overrides FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.payment_admin_audit_trail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_admin_audit_trail FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_admin_audit_trail FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_registrations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_registrations FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_scores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_scores FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_judge_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_judge_scores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_judge_scores FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_round_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_round_aggregates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_round_aggregates FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_final_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_final_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_final_results FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_match_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_match_pairings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_match_pairings FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.poomsae_judge_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poomsae_judge_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.poomsae_judge_assignments FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.kyorugi_match_pairings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_match_pairings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyorugi_match_pairings FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.match_referee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_referee_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.match_referee_assignments FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.kyorugi_judge_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_judge_scores FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyorugi_judge_scores FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.kyorugi_round_aggregates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_round_aggregates FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyorugi_round_aggregates FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.kyorugi_final_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyorugi_final_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.kyorugi_final_results FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.competition_final_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_final_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.competition_final_results FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.athlete_federal_rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.athlete_federal_rankings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.athlete_federal_rankings FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.federation_ranking_points_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.federation_ranking_points_history FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.federation_ranking_points_history FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.pss_data_feeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pss_data_feeds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.pss_data_feeds FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.grade_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_passages FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.grade_passages FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.bracket_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_approval_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bracket_approval_requests FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.bracket_approval_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_approval_votes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bracket_approval_votes FROM PUBLIC, anon, authenticated, service_role;

ALTER TABLE public.bracket_disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bracket_disputes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.bracket_disputes FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
