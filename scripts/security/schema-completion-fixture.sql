-- Phase 20 : proposition TEST uniquement. Aucun déploiement ni replay de migrations.
BEGIN;
DO $guard$
DECLARE t text; n bigint;
BEGIN
  IF current_database() <> 'tkd365_phase18_fixture'
    OR current_user <> 'fixture_admin'
    OR current_setting('tkd365.phase20_fixture',true) IS DISTINCT FROM 'local-disposable'
    OR inet_server_addr() IS NOT NULL
    OR (SELECT count(*) FROM pg_tables WHERE schemaname='public') <> 45
    OR (SELECT count(*) FROM pg_policies WHERE schemaname='public') <> 9
    OR EXISTS (SELECT 1 FROM auth.users)
    OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace ns ON ns.oid=c.relnamespace
      WHERE ns.nspname='public' AND c.relkind IN ('r','p')
      AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity))
  THEN RAISE EXCEPTION 'phase20 requires empty isolated phase19 fixture'; END IF;
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'phase20 requires empty baseline'; END IF;
  END LOOP;
END;
$guard$;

-- Source : 20260811160000_casse_registration_workflow.sql
CREATE TABLE public.casse_registrations (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  club_name             text NOT NULL DEFAULT '',
  athlete_name          text NOT NULL DEFAULT '',
  athlete_license       text DEFAULT '',
  athlete_dob           date DEFAULT NULL,
  athlete_gender        text NOT NULL DEFAULT 'H' CHECK (athlete_gender IN ('H', 'F')),
  belt_grade            text DEFAULT '',
  age_category          text DEFAULT '',
  weight_category       text NOT NULL DEFAULT '',
  board_difficulty      text NOT NULL DEFAULT 'niveau_1'
    CHECK (board_difficulty IN ('niveau_1', 'niveau_2', 'niveau_3', 'niveau_4', 'niveau_5')),
  board_count           integer NOT NULL DEFAULT 1 CHECK (board_count >= 1 AND board_count <= 10),
  technique_type        text DEFAULT '',
  coach1_name           text DEFAULT '',
  coach1_license        text DEFAULT '',
  coach2_name           text DEFAULT '',
  coach2_license        text DEFAULT '',
  registration_status   text NOT NULL DEFAULT 'pending'
    CHECK (registration_status IN ('pending', 'approved', 'rejected', 'waitlisted')),
  payment_status        text NOT NULL DEFAULT 'en_attente'
    CHECK (payment_status IN ('en_attente', 'payé', 'exonéré', 'remboursé')),
  notes                 text DEFAULT '',
  submitted_by          uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by           uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at           timestamptz DEFAULT NULL,
  created_at            timestamptz DEFAULT now(),
  updated_at            timestamptz DEFAULT now()
);

-- Source : 20260811170000_casse_judge_scoring.sql
CREATE TABLE public.casse_judge_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label text NOT NULL DEFAULT '',
  judge_number integer NOT NULL CHECK (judge_number BETWEEN 1 AND 5),
  judge_name text NOT NULL DEFAULT '',
  score_technique numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_technique >= 0 AND score_technique <= 10),
  score_presentation numeric(5,2) NOT NULL DEFAULT 0 CHECK (score_presentation >= 0 AND score_presentation <= 10),
  deductions numeric(5,2) NOT NULL DEFAULT 0 CHECK (deductions >= 0 AND deductions <= 5),
  judge_notes text NOT NULL DEFAULT '',
  is_locked boolean NOT NULL DEFAULT false,
  entered_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, round_number, judge_number)
);

-- Source : 20260811170000_casse_judge_scoring.sql
CREATE TABLE public.casse_round_aggregates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id uuid REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  round_label text NOT NULL DEFAULT '',
  judges_count integer NOT NULL DEFAULT 0,
  raw_technique_sum numeric(7,2) NOT NULL DEFAULT 0,
  raw_presentation_sum numeric(7,2) NOT NULL DEFAULT 0,
  deductions_sum numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_technique numeric(7,2) NOT NULL DEFAULT 0,
  trimmed_presentation numeric(7,2) NOT NULL DEFAULT 0,
  round_total numeric(7,2) NOT NULL DEFAULT 0,
  is_finalized boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id, round_number)
);

-- Source : 20260811180000_casse_final_results.sql
CREATE TABLE public.casse_final_results (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id          uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  registration_id         uuid NOT NULL REFERENCES public.casse_registrations(id) ON DELETE CASCADE,
  category_name           text NOT NULL,
  athlete_name            text NOT NULL,
  athlete_club            text NOT NULL DEFAULT '',
  gender                  text NOT NULL DEFAULT '',
  weight_category         text NOT NULL DEFAULT '',
  board_difficulty        text NOT NULL DEFAULT '',
  board_count             integer NOT NULL DEFAULT 0,
  technique_type          text NOT NULL DEFAULT '',
  age_category            text NOT NULL DEFAULT '',
  attempt1_score          numeric(6,2),
  attempt2_score          numeric(6,2),
  attempt3_score          numeric(6,2),
  total_score             numeric(6,2) NOT NULL DEFAULT 0,
  final_rank              integer,
  medal                   text CHECK (medal IN ('gold', 'silver', 'bronze')),
  ranking_points_awarded  integer NOT NULL DEFAULT 0,
  ranking_delta           integer NOT NULL DEFAULT 0,
  previous_rank           integer,
  new_rank                integer,
  notes                   text NOT NULL DEFAULT '',
  published_at            timestamptz,
  published_by            uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (registration_id)
);

-- Source : 20260811220000_poomsae_casse_match_pairings.sql
CREATE TABLE public.casse_match_pairings (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid REFERENCES public.competitions(id) ON DELETE CASCADE,
  -- Category dimensions
  belt_grade          text NOT NULL DEFAULT '',
  weight_category     text NOT NULL DEFAULT '',
  board_difficulty    text NOT NULL DEFAULT 'niveau_1' CHECK (board_difficulty IN ('niveau_1', 'niveau_2', 'niveau_3', 'niveau_4', 'niveau_5')),
  age_category        text NOT NULL DEFAULT '',
  gender              text NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  -- Format
  format              text NOT NULL DEFAULT 'round_robin' CHECK (format IN ('round_robin', 'knockout', 'double_elimination')),
  bracket_side text CHECK (bracket_side IN ('winners','losers','grand_final')),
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
  duration_minutes    integer NOT NULL DEFAULT 5,
  -- Status & results
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  winner_name         text DEFAULT '',
  score_athlete1      text DEFAULT '',
  score_athlete2      text DEFAULT '',
  notes               text DEFAULT '',
  created_at          timestamptz DEFAULT now(),
  updated_at          timestamptz DEFAULT now()
);

-- Source : 20260419300000_post_competition_recorder.sql
CREATE TABLE public.casse_match_results (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  category            TEXT NOT NULL,
  stage               TEXT NOT NULL DEFAULT 'finale',
  match_number        INTEGER NOT NULL DEFAULT 1,
  athlete_name        TEXT NOT NULL,
  athlete_club        TEXT,
  board_breaks        INTEGER NOT NULL DEFAULT 0,
  technique_score     NUMERIC(5,2) NOT NULL DEFAULT 0,
  difficulty_score    NUMERIC(5,2) NOT NULL DEFAULT 0,
  total_score         NUMERIC(5,2) GENERATED ALWAYS AS (technique_score + difficulty_score) STORED,
  final_rank          INTEGER,
  medal               TEXT CHECK (medal IN ('gold','silver','bronze')),
  notes               TEXT,
  recorded_by         UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260419300000_post_competition_recorder.sql
CREATE TABLE public.post_competition_rankings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id        UUID REFERENCES public.competitions(id) ON DELETE CASCADE,
  discipline            TEXT NOT NULL CHECK (discipline IN ('Kyorugi','Poomsae','Casse')),
  category              TEXT NOT NULL,
  athlete_id            UUID REFERENCES public.athletes(id) ON DELETE SET NULL,
  athlete_name          TEXT NOT NULL,
  athlete_club          TEXT,
  final_rank            INTEGER NOT NULL,
  medal                 TEXT CHECK (medal IN ('gold','silver','bronze')),
  total_score           NUMERIC(7,2),
  ranking_points        INTEGER NOT NULL DEFAULT 0,
  previous_ranking      INTEGER,
  new_ranking           INTEGER,
  ranking_delta         INTEGER GENERATED ALWAYS AS (
                          CASE WHEN previous_ranking IS NOT NULL AND new_ranking IS NOT NULL
                               THEN previous_ranking - new_ranking
                               ELSE 0 END
                        ) STORED,
  notes                 TEXT,
  recorded_by           UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at            TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (competition_id, discipline, category, final_rank)
);

-- Source : 20260716180000_poomsae_casse_age_weight_templates.sql
CREATE TABLE public.poomsae_age_weight_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  age_group     TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  weight_min    NUMERIC NOT NULL DEFAULT 0,
  weight_max    NUMERIC NOT NULL DEFAULT 999,
  age_min       INTEGER DEFAULT NULL,
  age_max       INTEGER DEFAULT NULL,
  category_type TEXT NOT NULL DEFAULT 'individual' CHECK (category_type IN ('individual', 'pair', 'team', 'freestyle')),
  description   TEXT DEFAULT '',
  is_official   BOOLEAN DEFAULT false,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260716180000_poomsae_casse_age_weight_templates.sql
CREATE TABLE public.casse_age_weight_templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  age_group     TEXT NOT NULL DEFAULT '',
  gender        TEXT NOT NULL DEFAULT 'H' CHECK (gender IN ('H', 'F', 'Mixte')),
  weight_min    NUMERIC NOT NULL DEFAULT 0,
  weight_max    NUMERIC NOT NULL DEFAULT 999,
  age_min       INTEGER DEFAULT NULL,
  age_max       INTEGER DEFAULT NULL,
  break_type    TEXT NOT NULL DEFAULT 'power' CHECK (break_type IN ('power', 'speed', 'technical', 'freestyle')),
  description   TEXT DEFAULT '',
  is_official   BOOLEAN DEFAULT false,
  is_active     BOOLEAN DEFAULT true,
  sort_order    INTEGER DEFAULT 0,
  created_by    UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Source : 20260629100000_competition_auto_publish_notifications.sql
CREATE TABLE public.competition_results_publications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    UUID NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  published_by      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_athletes    INT NOT NULL DEFAULT 0,
  categories_count  INT NOT NULL DEFAULT 0,
  pub_status        TEXT NOT NULL DEFAULT 'draft' CHECK (pub_status IN ('draft', 'published', 'archived')),
  notes             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (competition_id)
);

-- Source : 20260717150000_leaderboard_publish_log.sql
CREATE TABLE public.leaderboard_publish_log (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id    uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  category_key      text NOT NULL,
  publish_status    text NOT NULL DEFAULT 'draft' CHECK (publish_status IN ('draft', 'published', 'archived')),
  published_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  published_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competition_id, category_key)
);

-- Les sept objets suivants sont des CONTRATS CANDIDATS, et non des DDL historiques.
-- Source : accreditation-scan, admin-templates, event-checkin, athlete-registration-portal,
-- et 20261214_scope_accreditation_badge_access.sql. Aucun secret ou jeton réel.
CREATE TABLE public.accreditation_badges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  holder_name text NOT NULL, holder_email text,
  access_level text NOT NULL CHECK(access_level IN ('athlete','coach','officiel','staff','volontaire','media','vip','jury')),
  competition_id uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  competition_name text, qr_token text NOT NULL UNIQUE CHECK(length(btrim(qr_token))>0),
  is_active boolean NOT NULL DEFAULT false, valid_from timestamptz NOT NULL, valid_until timestamptz,
  zone_access text[] NOT NULL DEFAULT '{}', scan_count integer NOT NULL DEFAULT 0 CHECK(scan_count>=0),
  last_scanned_at timestamptz, notes text, category_name text,
  tatami_number integer CHECK(tatami_number>0), schedule_time timestamptz,
  athlete_license text, club_name text, club_id uuid REFERENCES public.clubs(id) ON DELETE RESTRICT,
  club_link_status text NOT NULL DEFAULT 'unassigned',
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(valid_until IS NULL OR valid_until>=valid_from),
  CHECK((club_link_status='verified' AND club_id IS NOT NULL) OR
    (club_link_status IN ('unassigned','needs_review') AND club_id IS NULL))
);
CREATE TABLE public.accreditation_scan_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  badge_id uuid NOT NULL REFERENCES public.accreditation_badges(id) ON DELETE RESTRICT,
  holder_name text, access_level text, gate_name text,
  scan_result text NOT NULL CHECK(scan_result IN ('granted','denied')), reason text,
  scanned_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  scanned_at timestamptz NOT NULL DEFAULT now()
);

-- athlete-registration-portal et admin-templates : catégories indépendantes, sans seed.
CREATE TABLE public.poomsae_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, age_group text,
  gender text NOT NULL CHECK(gender IN ('H','F','Mixte')), description text
);
CREATE TABLE public.casse_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, age_group text,
  gender text NOT NULL CHECK(gender IN ('H','F','Mixte')), description text
);

-- federalReportingSources.ts et correction Mobile Money 20260620110000.
CREATE TABLE public.manual_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_ref text, description text,
  amount numeric NOT NULL CHECK(amount>=0), currency text NOT NULL, status text NOT NULL,
  participation_fee_id uuid REFERENCES public.participation_fees(id) ON DELETE RESTRICT,
  payment_date date, payment_method public.payment_method_type,
  mobile_money_operator text, mobile_money_phone text, mobile_money_transaction_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- push-competition-results et competition-consolidated-stats.
-- Les noms de clubs n'établissent pas une identité fédérale : aucune lecture publique ici.
CREATE TABLE public.national_leaderboard_pushes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
  competition_name text, pushed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  pushed_at timestamptz, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
  categories_pushed integer NOT NULL DEFAULT 0 CHECK(categories_pushed>=0),
  athletes_updated integer NOT NULL DEFAULT 0 CHECK(athletes_updated>=0),
  rank_changes integer NOT NULL DEFAULT 0 CHECK(rank_changes>=0),
  medals_awarded integer NOT NULL DEFAULT 0 CHECK(medals_awarded>=0),
  clubs_updated integer NOT NULL DEFAULT 0 CHECK(clubs_updated>=0),
  error_message text, notes text, UNIQUE(id,competition_id)
);
CREATE TABLE public.club_competition_standings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
  push_id uuid NOT NULL, club_name text NOT NULL,
  gold_medals integer NOT NULL DEFAULT 0 CHECK(gold_medals>=0),
  silver_medals integer NOT NULL DEFAULT 0 CHECK(silver_medals>=0),
  bronze_medals integer NOT NULL DEFAULT 0 CHECK(bronze_medals>=0),
  total_medals integer NOT NULL DEFAULT 0 CHECK(total_medals=gold_medals+silver_medals+bronze_medals),
  total_points integer NOT NULL DEFAULT 0 CHECK(total_points>=0),
  FOREIGN KEY(push_id,competition_id) REFERENCES public.national_leaderboard_pushes(id,competition_id) ON DELETE RESTRICT,
  UNIQUE(push_id,club_name)
);

-- Corrections historiques retenues et invariants supplémentaires de recette.
ALTER TABLE public.competition_workflow_states ADD COLUMN phase text NOT NULL DEFAULT 'draft'
  CHECK(phase IN ('draft','open','closed','draws','tatami','scoring','results','published','archived'));
ALTER TABLE public.competition_final_results ADD COLUMN publish_status text NOT NULL DEFAULT 'draft'
  CHECK(publish_status IN ('draft','published','archived'));
ALTER TABLE public.casse_registrations ADD UNIQUE(id,competition_id);
ALTER TABLE public.casse_judge_scores ADD CHECK(registration_id IS NULL OR competition_id IS NOT NULL),
  ADD FOREIGN KEY(registration_id,competition_id) REFERENCES public.casse_registrations(id,competition_id);
ALTER TABLE public.casse_round_aggregates ADD CHECK(registration_id IS NULL OR competition_id IS NOT NULL),
  ADD FOREIGN KEY(registration_id,competition_id) REFERENCES public.casse_registrations(id,competition_id);
ALTER TABLE public.casse_final_results
  ADD FOREIGN KEY(registration_id,competition_id) REFERENCES public.casse_registrations(id,competition_id);

DO $lock$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'casse_registrations','casse_judge_scores','casse_round_aggregates','casse_final_results',
    'casse_match_pairings','casse_match_results','post_competition_rankings','poomsae_age_weight_templates',
    'casse_age_weight_templates','competition_results_publications','leaderboard_publish_log',
    'accreditation_badges','accreditation_scan_logs','poomsae_categories','casse_categories',
    'manual_payments','national_leaderboard_pushes','club_competition_standings'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',t);
  END LOOP;
END;
$lock$;

-- Club exact, vérifié, identité active issue de la politique phase 19.
GRANT SELECT(id,club_id,competition_id,club_link_status,access_level,is_active,valid_from,valid_until)
 ON public.accreditation_badges TO authenticated;
CREATE POLICY fixture20_badge_club ON public.accreditation_badges FOR SELECT TO authenticated
USING (club_link_status='verified' AND club_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.user_profiles p WHERE p.id=auth.uid() AND p.role='club'
    AND p.club_id=accreditation_badges.club_id::text
));
GRANT SELECT(id,badge_id,scan_result,scanned_at) ON public.accreditation_scan_logs TO authenticated;
CREATE POLICY fixture20_scan_club ON public.accreditation_scan_logs FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.accreditation_badges b WHERE b.id=accreditation_scan_logs.badge_id));

-- Publication à trois verrous : workflow officiel, publication officielle, résultat publié.
-- Projection sans nom, club, licence, notes ni coordonnées; aucun droit d'écriture.
GRANT SELECT(competition_id,phase,results_published) ON public.competition_workflow_states TO anon,authenticated;
CREATE POLICY fixture20_official_workflow ON public.competition_workflow_states FOR SELECT TO anon,authenticated
USING (phase IN ('published','archived') AND results_published IS TRUE);
GRANT SELECT(competition_id,pub_status,published_at) ON public.competition_results_publications TO anon,authenticated;
CREATE POLICY fixture20_official_publication ON public.competition_results_publications FOR SELECT TO anon,authenticated
USING (pub_status IN ('published','archived') AND published_at IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.competition_workflow_states w WHERE w.competition_id=competition_results_publications.competition_id
 AND w.phase IN ('published','archived') AND w.results_published IS TRUE
));
GRANT SELECT(id,competition_id,category_name,final_rank,medal,total_score,publish_status)
 ON public.competition_final_results TO anon,authenticated;
CREATE POLICY fixture20_official_generic_result ON public.competition_final_results FOR SELECT TO anon,authenticated
USING (publish_status IN ('published','archived') AND EXISTS (
 SELECT 1 FROM public.competition_results_publications p WHERE p.competition_id=competition_final_results.competition_id
));
DO $results$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['casse_final_results','poomsae_final_results','kyorugi_final_results'] LOOP
    EXECUTE format('GRANT SELECT(id,competition_id,category_name,final_rank,medal,total_score,published_at) ON public.%I TO anon,authenticated',t);
    EXECUTE format('CREATE POLICY fixture20_official_result ON public.%I FOR SELECT TO anon,authenticated
      USING (published_at IS NOT NULL AND EXISTS (SELECT 1 FROM public.competition_results_publications p
      WHERE p.competition_id=%I.competition_id))',t,t);
  END LOOP;
END;
$results$;
COMMIT;
