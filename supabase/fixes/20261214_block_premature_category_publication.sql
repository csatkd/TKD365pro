-- TKD365 — Empêcher la publication directe d'une catégorie avant la phase
-- officielle « published » de la compétition.
--
-- À exécuter manuellement dans le projet Supabase après vérification du
-- pré-contrôle ci-dessous. Ce fichier n'est pas appliqué automatiquement.
-- Aucun résultat existant n'est modifié ou supprimé.

-- Pré-contrôle : identifie les lignes déjà marquées publiées avant la phase
-- officielle. Ces lignes restent inchangées par le correctif et doivent être
-- examinées séparément.
SELECT
  'competition_final_results' AS table_name,
  r.id,
  r.competition_id,
  r.category_name AS category,
  w.phase
FROM public.competition_final_results AS r
LEFT JOIN public.competition_workflow_states AS w
  ON w.competition_id = r.competition_id
WHERE r.publish_status = 'published'
  AND w.phase IS DISTINCT FROM 'published'
ORDER BY r.competition_id, r.category_name;

SELECT
  'leaderboard_publish_log' AS table_name,
  l.id,
  l.competition_id,
  l.category_key AS category,
  w.phase
FROM public.leaderboard_publish_log AS l
LEFT JOIN public.competition_workflow_states AS w
  ON w.competition_id = l.competition_id
WHERE l.publish_status = 'published'
  AND w.phase IS DISTINCT FROM 'published'
ORDER BY l.competition_id, l.category_key;

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_competition_category_publication_phase()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.publish_status = 'published'
    AND (
      NEW.competition_id IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM public.competition_workflow_states AS workflow
        WHERE workflow.competition_id = NEW.competition_id
          AND workflow.phase = 'published'
      )
    )
  THEN
    RAISE EXCEPTION
      'Les résultats d''une catégorie ne peuvent pas être publiés avant la phase officielle « published ».'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_competition_category_publication_phase()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_final_result_publication_phase
  ON public.competition_final_results;
CREATE TRIGGER trg_guard_final_result_publication_phase
  BEFORE INSERT OR UPDATE OF publish_status
  ON public.competition_final_results
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_competition_category_publication_phase();

DROP TRIGGER IF EXISTS trg_guard_leaderboard_publication_phase
  ON public.leaderboard_publish_log;
CREATE TRIGGER trg_guard_leaderboard_publication_phase
  BEFORE INSERT OR UPDATE OF publish_status
  ON public.leaderboard_publish_log
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_competition_category_publication_phase();

COMMIT;
NOTIFY pgrst, 'reload schema';
