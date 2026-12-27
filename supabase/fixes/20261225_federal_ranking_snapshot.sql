-- Après 20261215_harden_competition_publication_rankings_archive.sql.
-- Ne lance aucun recalcul. Tester avec check:supabase-competition-security --preview-ranking-fix.
BEGIN;
SET LOCAL lock_timeout = '3s';

-- Le profil (user_profiles) n'est PAS la fiche (athletes). Conserver aussi
-- une clé stable pour les fiches sans compte, sans exposer la licence.
ALTER TABLE public.federation_ranking_points_history ADD COLUMN IF NOT EXISTS ranking_key text;
ALTER TABLE public.athlete_federal_rankings ADD COLUMN IF NOT EXISTS ranking_key text;
-- Reprendre uniquement les anciens profils non ambigus. Ne pas fusionner
-- des lignes historiques sur une simple ressemblance de nom.
UPDATE public.athlete_federal_rankings a
SET ranking_key = 'profile:' || a.athlete_id
WHERE a.ranking_key IS NULL AND a.athlete_id IS NOT NULL
  AND NOT EXISTS (SELECT FROM public.athlete_federal_rankings b
                  WHERE b.athlete_id = a.athlete_id AND b.id <> a.id);
ALTER TABLE public.athlete_federal_rankings DROP CONSTRAINT IF EXISTS uq_athlete_federal_rankings_name;
CREATE UNIQUE INDEX IF NOT EXISTS uq_federal_ranking_key ON public.athlete_federal_rankings(ranking_key);
CREATE UNIQUE INDEX IF NOT EXISTS uq_federation_ranking_points_history_source_result
  ON public.federation_ranking_points_history(competition_id, discipline, source_result_id)
  WHERE source_result_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.snapshot_federation_ranking_points_unchecked(p_competition_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  comp record;
  r record;
  difficulty text;
  points integer;
  previous_rank integer;
  next_rank integer;
  total integer;
  eligible integer := 0;
BEGIN
  -- Sérialiser les cumuls, même pour deux compétitions différentes.
  PERFORM pg_advisory_xact_lock(365, 61);
  SELECT name, coalesce(nullif(btrim(date_start::text), '')::date, current_date) AS start_date
    INTO STRICT comp FROM public.competitions WHERE id = p_competition_id;

  FOR r IN
    WITH results AS (
      SELECT 'Kyorugi' AS discipline, f.id, f.category_name, f.final_rank, f.medal,
             f.athlete_name, f.athlete_club, reg.id AS registration, reg.athlete_name AS registered_name,
             reg.club_name, reg.athlete_id AS fiche, reg.athlete_license, reg.registrant_type
      FROM public.kyorugi_final_results f LEFT JOIN public.kyorugi_registrations reg
        ON reg.id = f.registration_id AND reg.competition_id = f.competition_id
      WHERE f.competition_id = p_competition_id
      UNION ALL
      SELECT 'Poomsae', f.id, f.category_name, f.final_rank, f.medal,
             f.athlete_name, f.athlete_club, reg.id, reg.athlete_name,
             reg.club_name, NULL::uuid, reg.athlete_license, reg.registrant_type
      FROM public.poomsae_final_results f LEFT JOIN public.poomsae_registrations reg
        ON reg.id = f.registration_id AND reg.competition_id = f.competition_id
      WHERE f.competition_id = p_competition_id
      UNION ALL
      SELECT 'Casse', f.id, f.category_name, f.final_rank, f.medal,
             f.athlete_name, f.athlete_club, reg.id, reg.athlete_name,
             reg.club_name, NULL::uuid, reg.athlete_license, 'individual'
      FROM public.casse_final_results f LEFT JOIN public.casse_registrations reg
        ON reg.id = f.registration_id AND reg.competition_id = f.competition_id
      WHERE f.competition_id = p_competition_id
    )
    SELECT s.*, u.id AS profile_id,
           coalesce('profile:' || u.id, 'athlete:' || a.id,
                    s.discipline || ':registration:' || s.registration,
                    s.discipline || ':result:' || s.id) AS identity_key
    FROM results s
    LEFT JOIN public.athletes a ON coalesce(s.registrant_type, 'individual') = 'individual'
      AND (a.id = s.fiche OR (s.fiche IS NULL AND a.license_no = nullif(btrim(s.athlete_license), '')))
    LEFT JOIN public.user_profiles u ON u.id = a.user_id
    WHERE s.final_rank > 0
    ORDER BY s.discipline, s.id
  LOOP
    -- L'API attend le nombre de résultats couverts (même après une reprise).
    eligible := eligible + 1;
    CONTINUE WHEN EXISTS (SELECT FROM public.federation_ranking_points_history h
      WHERE h.competition_id = p_competition_id AND h.discipline = r.discipline AND h.source_result_id = r.id);
    SELECT coalesce((SELECT cc.category_difficulty FROM public.competition_categories cc
      WHERE cc.competition_id = p_competition_id AND cc.name = r.category_name ORDER BY cc.id LIMIT 1), 'standard')
      INTO difficulty;
    points := public.compute_federation_ranking_points(r.final_rank, difficulty);
    SELECT coalesce(sum(h.computed_points), 0) + points,
           (array_agg(h.rank_after ORDER BY h.snapshot_at DESC, h.id))[1]
      INTO total, previous_rank FROM public.federation_ranking_points_history h
      WHERE coalesce(h.ranking_key, 'profile:' || h.athlete_id) = r.identity_key;
    SELECT count(*) + 1 INTO next_rank FROM (
      SELECT 1 FROM public.federation_ranking_points_history h
      GROUP BY coalesce(h.ranking_key, 'profile:' || h.athlete_id, 'legacy:' || h.id)
      HAVING sum(h.computed_points) > total
    ) higher;
    INSERT INTO public.federation_ranking_points_history (
      competition_id, competition_name, competition_date, discipline, source_result_id,
      ranking_key, athlete_id, athlete_name, athlete_club, category_name, category_difficulty,
      final_rank, medal, base_points, difficulty_multiplier, computed_points, cumulative_points,
      rank_before, rank_after, rank_delta, snapshot_at
    ) VALUES (
      p_competition_id, comp.name, comp.start_date, r.discipline, r.id,
      r.identity_key, r.profile_id, coalesce(nullif(btrim(r.athlete_name), ''), r.registered_name),
      coalesce(nullif(btrim(r.athlete_club), ''), r.club_name), r.category_name, difficulty,
      r.final_rank, r.medal, public.compute_federation_ranking_points(r.final_rank, 'standard'),
      public.compute_federation_ranking_points(1, difficulty) / 100.0, points, total,
      previous_rank, next_rank, coalesce(previous_rank - next_rank, 1), clock_timestamp()
    ) ON CONFLICT (competition_id, discipline, source_result_id) WHERE source_result_id IS NOT NULL DO NOTHING;
  END LOOP;
  RETURN eligible;
END $$;

-- Recalcul absolu, jamais additif. Garder les classements antérieurs sans
-- historique et ne jamais rattacher un homonyme sur son seul nom.
CREATE OR REPLACE FUNCTION public.refresh_athlete_federal_rankings_unchecked()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(365, 61);
  WITH history AS (
    SELECT h.*, coalesce(h.ranking_key, 'profile:' || h.athlete_id, 'legacy:' || h.id) AS identity_key
    FROM public.federation_ranking_points_history h
  ), latest AS (
    SELECT DISTINCT ON (identity_key) * FROM history ORDER BY identity_key, snapshot_at DESC, id
  )
  INSERT INTO public.athlete_federal_rankings (
    ranking_key, athlete_id, athlete_name, athlete_club, last_competition_id,
    total_points, kyorugi_points, poomsae_points, casse_points,
    gold_medals, silver_medals, bronze_medals, competitions_count
  )
  SELECT l.identity_key, l.athlete_id, l.athlete_name, l.athlete_club, l.competition_id,
         sum(h.computed_points),
         coalesce(sum(h.computed_points) FILTER (WHERE h.discipline = 'Kyorugi'), 0),
         coalesce(sum(h.computed_points) FILTER (WHERE h.discipline = 'Poomsae'), 0),
         coalesce(sum(h.computed_points) FILTER (WHERE h.discipline = 'Casse'), 0),
         count(*) FILTER (WHERE h.medal = 'gold'), count(*) FILTER (WHERE h.medal = 'silver'),
         count(*) FILTER (WHERE h.medal = 'bronze'), count(DISTINCT h.competition_id)
  FROM latest l JOIN history h USING (identity_key)
  GROUP BY l.identity_key, l.athlete_id, l.athlete_name, l.athlete_club, l.competition_id
  ON CONFLICT (ranking_key) DO UPDATE SET
    athlete_id = excluded.athlete_id, athlete_name = excluded.athlete_name, athlete_club = excluded.athlete_club,
    last_competition_id = excluded.last_competition_id, total_points = excluded.total_points,
    kyorugi_points = excluded.kyorugi_points, poomsae_points = excluded.poomsae_points,
    casse_points = excluded.casse_points, gold_medals = excluded.gold_medals,
    silver_medals = excluded.silver_medals, bronze_medals = excluded.bronze_medals,
    competitions_count = excluded.competitions_count, last_updated_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  WITH ranked AS (
    SELECT id, row_number() OVER (ORDER BY total_points DESC, gold_medals DESC, silver_medals DESC, ranking_key, id) AS pos
    FROM public.athlete_federal_rankings
  )
  UPDATE public.athlete_federal_rankings a SET rank_position = ranked.pos FROM ranked WHERE a.id = ranked.id;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.snapshot_federation_ranking_points_unchecked(uuid),
  public.refresh_athlete_federal_rankings_unchecked() FROM PUBLIC, anon, authenticated;
COMMIT;
